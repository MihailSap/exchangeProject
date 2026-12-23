package ru.urfu.exchangeProject.service.impl;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.urfu.exchangeProject.exception.customEx.news.BadRequestException;
import ru.urfu.exchangeProject.model.lot.*;
import ru.urfu.exchangeProject.model.lot.want.Want;
import ru.urfu.exchangeProject.model.lot.want.WantType;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.model.user.UserStatus;
import ru.urfu.exchangeProject.repository.LotRepository;
import ru.urfu.exchangeProject.repository.OfferRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class LotDiscoveryService {
    private final LotRepository lots;
    private final OfferRepository offers;

    public LotDiscoveryService(LotRepository lots, OfferRepository offers) {
        this.lots = lots;
        this.offers = offers;
    }

    public record Recommendations(List<Lot> items, long total) {}

    @Transactional(readOnly = true)
    public Recommendations recommend(User user, String q, Long categoryId, String region, LotType type, boolean delivery, boolean pickup, BigDecimal min, BigDecimal max, int page, int size) {
        if (page < 1 || size < 1 || size > 100 || q != null && q.length() > 200 || min != null && min.signum() < 0 || max != null && max.signum() < 0 || min != null && max != null && min.compareTo(max) > 0) throw new BadRequestException();
        String query = q == null ? "" : q.trim().toLowerCase(Locale.ROOT);
        Set<Long> excluded = user == null ? Set.of() : new HashSet<>(offers.findTargetIdsByInitiator(user.getId()));
        List<Lot> owned = user == null ? List.of() : lots.findByUser_IdAndStatus(user.getId(), LotStatus.ACTIVE);
        Set<Long> categories = new HashSet<>();
        Set<String> keywords = new HashSet<>();
        Set<Long> desiredLots = new HashSet<>();
        for (Lot lot : owned) {
            for (Want want : lot.getWants()) {
                if (want.getWantType() == WantType.CATEGORY && want.getCategory() != null) categories.add(want.getCategory().getId());
                if (want.getWantType() == WantType.KEYWORDS) keywords.addAll(words(want.getKeywords()));
                if (want.getWantType() == WantType.LOT && want.getTargetLot() != null) {
                    var match = java.util.regex.Pattern.compile("^(?:https?://[^\\s/]+)?(?:/lots/)?(\\d+)/?$").matcher(want.getTargetLot().trim());
                    if (match.matches()) {
                        try { desiredLots.add(Long.parseLong(match.group(1))); } catch (NumberFormatException ignored) { }
                    }
                }
            }
        }
        List<Lot> available = lots.findByStatusAndUser_StatusNot(LotStatus.ACTIVE, UserStatus.FROZEN);
        for (Lot lot : available) {
            if (desiredLots.contains(lot.getId()) && lot.getCategory() != null) categories.add(lot.getCategory().getId());
        }
        double mean = available.stream().filter(lot -> desiredLots.contains(lot.getId()) || matchesCategory(lot, categories) || overlap(keywords, words(lot.getTitle() + " " + lot.getDescription())) > 0)
                .map(Lot::getEstimatedCost).filter(Objects::nonNull).mapToDouble(BigDecimal::doubleValue).average().orElse(0);
        List<Lot> candidates = available.stream()
                .filter(lot -> user == null || !lot.getUser().getId().equals(user.getId()))
                .filter(lot -> !excluded.contains(lot.getId()) && lot.getEstimatedCost() != null && lot.getCategory() != null)
                .filter(lot -> query.isEmpty() || (lot.getTitle() + " " + lot.getDescription()).toLowerCase(Locale.ROOT).contains(query))
                .filter(lot -> categoryId == null || matchesCategory(lot, Set.of(categoryId)))
                .filter(lot -> region == null || region.isBlank() || region.equalsIgnoreCase(lot.getRegion()))
                .filter(lot -> type == null || lot.getType() == type)
                .filter(lot -> !delivery && !pickup || delivery && (lot.getDeliveryMethod() == DeliveryMethod.DELIVERY || lot.getDeliveryMethod() == DeliveryMethod.BOTH) || pickup && (lot.getDeliveryMethod() == DeliveryMethod.PICKUP || lot.getDeliveryMethod() == DeliveryMethod.BOTH))
                .filter(lot -> min == null || lot.getEstimatedCost().compareTo(min) >= 0)
                .filter(lot -> max == null || lot.getEstimatedCost().compareTo(max) <= 0).toList();
        List<Lot> selected = candidates;
        if (user != null && user.getRegion() != null) {
            List<Lot> local = candidates.stream().filter(lot -> Objects.equals(user.getRegion(), lot.getRegion())).toList();
            if (local.size() >= 5) selected = local;
        }
        Comparator<Lot> order = user == null ? Comparator.comparing(Lot::getPublishedAt, Comparator.nullsFirst(Comparator.naturalOrder())).reversed() : Comparator.comparingDouble((Lot lot) -> score(lot, user, categories, keywords, mean)).reversed();
        List<Lot> items = selected.stream().sorted(order.thenComparing(Lot::getId, Comparator.reverseOrder())).skip((long) (page - 1) * size).limit(size).toList();
        return new Recommendations(items, selected.size());
    }

    private boolean matchesCategory(Lot lot, Set<Long> categories) {
        var category = lot.getCategory();
        while (category != null) {
            if (categories.contains(category.getId())) return true;
            category = category.getParent();
        }
        return false;
    }

    private double score(Lot lot, User user, Set<Long> categories, Set<String> keywords, double mean) {
        double category = matchesCategory(lot, categories) ? 10 : 0;
        double keyword = keywords.isEmpty() ? 0 : 10.0 * overlap(keywords, words(lot.getTitle() + " " + lot.getDescription())) / keywords.size();
        double region = Objects.equals(user.getRegion(), lot.getRegion()) ? 10 : 0;
        double cost = mean == 0 ? 0 : 10 * Math.max(0, 1 - Math.abs(lot.getEstimatedCost().doubleValue() - mean) / mean);
        double rating = Math.max(0, lot.getOwnerRating() == null ? 0 : lot.getOwnerRating() * 2);
        double freshness = lot.getPublishedAt() == null ? 0 : Math.max(0, 10.0 * (1 - ChronoUnit.DAYS.between(lot.getPublishedAt(), Instant.now()) / 30.0));
        return category * .30 + keyword * .25 + region * .20 + cost * .15 + rating * .05 + freshness * .05;
    }

    private Set<String> words(String value) {
        if (value == null || value.isBlank()) return Set.of();
        return new HashSet<>(Arrays.asList(value.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+")));
    }

    private int overlap(Set<String> left, Set<String> right) {
        return (int) left.stream().filter(right::contains).count();
    }
}
