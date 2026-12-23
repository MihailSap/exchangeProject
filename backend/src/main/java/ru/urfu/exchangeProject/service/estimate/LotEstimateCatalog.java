package ru.urfu.exchangeProject.service.estimate;

import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.urfu.exchangeProject.dto.lot.LotEstimateRequest;
import ru.urfu.exchangeProject.exception.customEx.news.BadRequestException;
import ru.urfu.exchangeProject.model.category.Category;
import ru.urfu.exchangeProject.model.lot.LotStatus;
import ru.urfu.exchangeProject.model.user.UserStatus;
import ru.urfu.exchangeProject.repository.CategoryRepository;
import ru.urfu.exchangeProject.repository.LotRepository;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

@Service
public class LotEstimateCatalog {
    static final BigDecimal MAX_PRICE = new BigDecimal("99999999.99");
    private final LotRepository lots;
    private final CategoryRepository categories;

    public LotEstimateCatalog(LotRepository lots, CategoryRepository categories) {
        this.lots = lots;
        this.categories = categories;
    }

    record Candidate(long id, String title, String description, String region, LotStatus status,
                     Instant updatedAt, BigDecimal price) {}

    record Catalog(String category, List<Candidate> candidates) {}

    @Transactional(readOnly = true)
    public Catalog find(LotEstimateRequest request, long ownerId) {
        Category category = categories.findById(request.categoryId()).orElseThrow(BadRequestException::new);
        for (Category current = category; current != null; current = current.getParent()) {
            if (!Boolean.TRUE.equals(current.getActive())) throw new BadRequestException();
        }
        var candidates = lots.findEstimateCandidates(request.categoryId(), request.type(),
                List.of(LotStatus.ACTIVE, LotStatus.ARCHIVED, LotStatus.COMPLETED), UserStatus.FROZEN,
                Instant.now().minus(365, ChronoUnit.DAYS), MAX_PRICE,
                request.lotId() == null ? 0 : request.lotId(), ownerId,
                request.region() == null ? "" : request.region(), PageRequest.of(0, 300));
        return new Catalog(category.getName(), candidates.stream().map(lot -> new Candidate(lot.getId(),
                lot.getTitle(), lot.getDescription(), lot.getRegion(), lot.getStatus(), lot.getUpdatedAt(),
                lot.getEstimatedCost())).toList());
    }
}
