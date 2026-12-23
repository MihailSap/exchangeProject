package ru.urfu.exchangeProject.service.estimate;

import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import ru.urfu.exchangeProject.dto.lot.LotEstimateRequest;
import ru.urfu.exchangeProject.dto.lot.LotEstimateResponse;
import ru.urfu.exchangeProject.dto.lot.LotEstimateResponse.AiStatus;
import ru.urfu.exchangeProject.dto.lot.LotEstimateResponse.ExternalSource;
import ru.urfu.exchangeProject.dto.lot.LotEstimateResponse.SearchStatus;
import ru.urfu.exchangeProject.dto.lot.LotEstimateResponse.Source;
import ru.urfu.exchangeProject.exception.customEx.news.BadRequestException;
import ru.urfu.exchangeProject.exception.customEx.news.RateLimitExceededException;
import ru.urfu.exchangeProject.model.lot.LotStatus;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.Semaphore;
import java.util.stream.Collectors;

@Service
public class LotEstimateService {
    private static final int MIN_SAMPLES = 3;
    private static final int CANDIDATE_LIMIT = 40;
    private static final int MAX_CACHE_ENTRIES = 256;
    private static final Duration CACHE_TTL = Duration.ofMinutes(10);
    private static final Duration FAILURE_TTL = Duration.ofSeconds(30);
    private static final Duration RATE_WINDOW = Duration.ofMinutes(1);
    private static final int RATE_LIMIT = 6;
    private static final Set<String> GENERAL_WORDS = Set.of("товар", "лот", "обмен", "цена", "состояние", "хорошее", "отличное", "новый", "продам", "куплю", "для", "или", "есть", "как", "подойдет");
    private final LotEstimateCatalog catalog;
    private final OpenRouterEstimateClient openRouter;
    private final EstimateImages images;
    private final Object cacheLock = new Object();
    private final Map<String, Cached> cache = new LinkedHashMap<>();
    private final Map<String, CompletableFuture<LotEstimateResponse>> pending = new HashMap<>();
    private final Map<Long, Window> limits = new HashMap<>();
    private final Semaphore concurrentRequests = new Semaphore(4);

    private record Cached(LotEstimateResponse value, Instant expiresAt) {}
    private record Window(Instant expiresAt, int count) {}
    private record PricedSample(BigDecimal price, int weight) {}

    public LotEstimateService(LotEstimateCatalog catalog, OpenRouterEstimateClient openRouter, EstimateImages images) {
        this.catalog = catalog;
        this.openRouter = openRouter;
        this.images = images;
    }

    public LotEstimateResponse estimate(LotEstimateRequest request, long ownerId, List<String> storedNames,
                                        List<MultipartFile> uploads) {
        validate(request);
        List<String> prepared = images.prepare(storedNames, uploads);
        String key = fingerprint(request, ownerId, prepared);
        CompletableFuture<LotEstimateResponse> future;
        boolean leader;
        synchronized (cacheLock) {
            Instant now = Instant.now();
            cache.values().removeIf(entry -> !entry.expiresAt().isAfter(now));
            Cached cached = cache.get(key);
            if (cached != null) return cached.value();
            future = pending.get(key);
            leader = future == null;
            if (leader) {
                checkRateLimit(ownerId, now);
                if (!concurrentRequests.tryAcquire()) {
                    throw new RateLimitExceededException("Сервис оценки занят. Попробуйте чуть позже.");
                }
                future = new CompletableFuture<>();
                pending.put(key, future);
            }
        }
        if (!leader) return await(future);
        try {
            LotEstimateResponse value = calculate(request, ownerId, prepared, true);
            Duration ttl = value.aiStatus() == AiStatus.UNAVAILABLE || value.searchStatus() == SearchStatus.UNAVAILABLE
                    || value.searchStatus() == SearchStatus.NO_VERIFIED_RESULTS ? FAILURE_TTL : CACHE_TTL;
            synchronized (cacheLock) {
                if (cache.size() >= MAX_CACHE_ENTRIES) cache.remove(cache.keySet().iterator().next());
                cache.put(key, new Cached(value, Instant.now().plus(ttl)));
            }
            future.complete(value);
            return value;
        } catch (RuntimeException | Error failure) {
            future.completeExceptionally(failure);
            throw failure;
        } finally {
            synchronized (cacheLock) { pending.remove(key); }
            concurrentRequests.release();
        }
    }

    public LotEstimateResponse estimateFromSite(LotEstimateRequest request, long ownerId) {
        validate(request);
        return calculate(request, ownerId, List.of(), false);
    }

    private LotEstimateResponse calculate(LotEstimateRequest request, long ownerId, List<String> prepared, boolean aiRequested) {
        var snapshot = catalog.find(request, ownerId);
        List<LotEstimateCatalog.Candidate> candidates = candidateList(request, snapshot.candidates());
        AiStatus aiStatus = !aiRequested ? AiStatus.NOT_REQUESTED : openRouter.configured() ? AiStatus.UNAVAILABLE : AiStatus.UNCONFIGURED;
        Optional<OpenRouterEstimateClient.Analysis> analysis = aiRequested && openRouter.configured()
                ? openRouter.analyze(request, snapshot.category(), candidates, prepared) : Optional.empty();
        List<LotEstimateCatalog.Candidate> internal;
        if (analysis.isPresent()) {
            aiStatus = AiStatus.USED;
            Set<Long> selected = analysis.get().comparableIds();
            internal = candidates.stream().filter(candidate -> selected.contains(candidate.id())).toList();
        } else {
            internal = candidates.stream().filter(candidate -> isComparable(request, candidate)).toList();
        }
        SearchStatus searchStatus = internal.size() >= MIN_SAMPLES ? SearchStatus.NOT_REQUIRED : SearchStatus.NOT_ATTEMPTED;
        List<ExternalSource> external = List.of();
        if (internal.size() < MIN_SAMPLES && analysis.isPresent() && openRouter.webSearchEnabled()) {
            var search = openRouter.search(request, snapshot.category(), analysis.get());
            external = search.sources();
            searchStatus = !search.available() ? SearchStatus.UNAVAILABLE : external.isEmpty()
                    ? SearchStatus.NO_VERIFIED_RESULTS : SearchStatus.USED;
        }
        return result(request, internal, external, aiStatus, searchStatus, analysis.orElse(null));
    }

    private static List<LotEstimateCatalog.Candidate> candidateList(LotEstimateRequest request, List<LotEstimateCatalog.Candidate> candidates) {
        Set<String> title = words(request.title());
        Set<String> all = words(request.title() + " " + request.description());
        return candidates.stream().sorted(Comparator
                .comparingInt((LotEstimateCatalog.Candidate candidate) -> overlap(title, words(candidate.title())) * 4
                        + overlap(all, words(candidate.title() + " " + candidate.description()))).reversed()
                .thenComparing((LotEstimateCatalog.Candidate candidate) -> request.region() != null && request.region().equals(candidate.region()), Comparator.reverseOrder())
                .thenComparing(LotEstimateCatalog.Candidate::updatedAt, Comparator.reverseOrder())
                .thenComparing(LotEstimateCatalog.Candidate::id, Comparator.reverseOrder())).limit(CANDIDATE_LIMIT).toList();
    }

    private static boolean isComparable(LotEstimateRequest request, LotEstimateCatalog.Candidate candidate) {
        Set<String> title = words(request.title());
        Set<String> candidateWords = words(candidate.title() + " " + candidate.description());
        Set<String> numeric = title.stream().filter(word -> word.chars().anyMatch(Character::isDigit)).collect(Collectors.toSet());
        if (title.isEmpty() || !candidateWords.containsAll(numeric)) return false;
        boolean namedMatch = title.stream().anyMatch(word -> word.chars().noneMatch(Character::isDigit) && candidateWords.contains(word));
        return namedMatch && overlap(title, candidateWords) >= Math.max(1, (title.size() + 1) / 2);
    }

    static LotEstimateResponse result(LotEstimateRequest request, List<LotEstimateCatalog.Candidate> internal,
                                      List<ExternalSource> external, AiStatus aiStatus, SearchStatus searchStatus,
                                      OpenRouterEstimateClient.Analysis analysis) {
        int count = internal.size() + external.size();
        String product = analysis == null ? "" : analysis.product();
        List<String> characteristics = analysis == null ? List.of() : analysis.characteristics();
        String condition = analysis == null ? "" : analysis.condition();
        if (count < MIN_SAMPLES) {
            return new LotEstimateResponse(null, null, null, count, internal.size(), external.size(), Source.INSUFFICIENT,
                    aiStatus, searchStatus, product, characteristics, condition,
                    "Нужно хотя бы три сопоставимых предложения с подтверждённой ценой. Укажите свою стоимость.", external);
        }
        List<PricedSample> samples = new ArrayList<>();
        for (LotEstimateCatalog.Candidate candidate : internal) {
            int weight = candidate.status() == LotStatus.COMPLETED ? 2 : 3;
            if (request.region() != null && request.region().equals(candidate.region())) weight += 1;
            if (candidate.updatedAt().isAfter(Instant.now().minus(90, ChronoUnit.DAYS))) weight += 1;
            samples.add(new PricedSample(candidate.price(), weight));
        }
        for (ExternalSource source : external) samples.add(new PricedSample(source.price(), 1));
        List<BigDecimal> values = samples.stream().flatMap(sample -> java.util.stream.IntStream.range(0, sample.weight())
                .mapToObj(index -> sample.price())).sorted().toList();
        BigDecimal median = percentile(values, 0.50);
        List<BigDecimal> uniqueObservations = samples.stream().map(PricedSample::price).sorted().toList();
        BigDecimal lower = percentile(uniqueObservations, 0.25).min(median);
        BigDecimal upper = percentile(uniqueObservations, 0.75).max(median);
        Source source = external.isEmpty() ? Source.SITE : internal.isEmpty() ? Source.WEB : Source.HYBRID;
        String explanation = "Учитываются заявленные цены сопоставимых предложений. "
                + (internal.isEmpty() ? "Диапазон рассчитан по найденным рыночным аналогам. "
                : "Приоритет отдан данным сервиса, с учётом региона, давности и статуса лота. ")
                + "Рекомендуемая стоимость — взвешенная медиана; диапазон основан на квартилях фактических цен.";
        return new LotEstimateResponse(median, lower, upper, count, internal.size(), external.size(), source,
                aiStatus, searchStatus, product, characteristics, condition, explanation, external);
    }

    private static BigDecimal percentile(List<BigDecimal> sorted, double fraction) {
        double position = (sorted.size() - 1) * fraction;
        int lower = (int) Math.floor(position);
        int upper = (int) Math.ceil(position);
        return sorted.get(lower).add(sorted.get(upper).subtract(sorted.get(lower))
                .multiply(BigDecimal.valueOf(position - lower))).setScale(2, RoundingMode.HALF_UP).stripTrailingZeros();
    }

    private static Set<String> words(String value) {
        if (value == null || value.isBlank()) return Set.of();
        return java.util.Arrays.stream(value.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+"))
                .filter(word -> word.length() >= 2 && !GENERAL_WORDS.contains(word)).collect(Collectors.toSet());
    }

    private static int overlap(Set<String> left, Set<String> right) {
        return (int) left.stream().filter(right::contains).count();
    }

    private void checkRateLimit(long ownerId, Instant now) {
        limits.values().removeIf(window -> !window.expiresAt().isAfter(now));
        Window current = limits.get(ownerId);
        if (current != null && current.count() >= RATE_LIMIT) {
            throw new RateLimitExceededException("Слишком много запросов оценки. Попробуйте через минуту.");
        }
        limits.put(ownerId, current == null ? new Window(now.plus(RATE_WINDOW), 1)
                : new Window(current.expiresAt(), current.count() + 1));
    }

    private static LotEstimateResponse await(CompletableFuture<LotEstimateResponse> future) {
        try { return future.join(); }
        catch (CompletionException ex) {
            if (ex.getCause() instanceof RuntimeException failure) throw failure;
            throw ex;
        }
    }

    private static void validate(LotEstimateRequest request) {
        if (request.categoryId() == null || request.categoryId() <= 0 || request.type() == null || request.title() == null
                || request.title().trim().length() < 3 || request.title().length() > 120
                || request.description() != null && request.description().length() > 1000) throw new BadRequestException();
    }

    private static String fingerprint(LotEstimateRequest request, long ownerId, List<String> images) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            List<String> fields = new ArrayList<>(List.of(Long.toString(ownerId), String.valueOf(request.lotId()),
                    request.categoryId().toString(), String.valueOf(request.region()), request.type().name(),
                    request.title().trim(), request.description() == null ? "" : request.description().trim()));
            fields.addAll(images);
            for (String value : fields) {
                byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
                digest.update(java.nio.ByteBuffer.allocate(4).putInt(bytes.length).array());
                digest.update(bytes);
            }
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 недоступен", ex);
        }
    }
}
