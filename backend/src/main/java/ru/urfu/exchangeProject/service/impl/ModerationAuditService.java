package ru.urfu.exchangeProject.service.impl;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.urfu.exchangeProject.exception.customEx.news.BadRequestException;
import ru.urfu.exchangeProject.model.moderation.ModerationDecision;
import ru.urfu.exchangeProject.model.notification.NotificationPriority;
import ru.urfu.exchangeProject.model.notification.NotificationType;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.repository.ModerationDecisionRepository;
import ru.urfu.exchangeProject.service.NotificationService;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Locale;
import jakarta.persistence.criteria.Predicate;

@Service
public class ModerationAuditService {
    private final ModerationDecisionRepository repository;
    private final NotificationService notifications;

    public ModerationAuditService(ModerationDecisionRepository repository, NotificationService notifications) {
        this.repository = repository;
        this.notifications = notifications;
    }

    @Transactional
    public void record(User moderator, String action, Long targetId, String target, String href, String reason) {
        repository.save(new ModerationDecision(action, target, targetId, href, reason, moderator.getName(), moderator.getId()));
    }

    @Transactional
    public void warn(User moderator, User target, String reason) {
        if (reason == null || reason.trim().isEmpty() || reason.length() > 500) throw new BadRequestException();
        notifications.create(target, NotificationType.MODERATOR_WARNING, NotificationPriority.CRITICAL,
                "Предупреждение модератора", reason.trim(), null);
        record(moderator, "Предупреждение пользователя", target.getId(), target.getName(), "/users/" + target.getId(), reason.trim());
    }

    @Transactional(readOnly = true)
    public Page<ModerationDecision> search(String q, String action, Instant from, Instant to, int page, int size) {
        if (page < 1 || size < 1 || size > 100 || (from != null && to != null && from.isAfter(to))) throw new BadRequestException();
        String pattern = q == null ? "" : q.trim().toLowerCase(Locale.ROOT);
        Instant cutoff = Instant.now().minus(90, ChronoUnit.DAYS);
        return repository.findAll((root, query, cb) -> {
            var predicates = new ArrayList<Predicate>();
            predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), cutoff));
            if (from != null) predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), from));
            if (to != null) predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), to));
            if (action != null && !action.isBlank()) predicates.add(cb.equal(root.get("action"), action));
            if (!pattern.isBlank()) {
                String term = "%" + pattern + "%";
                predicates.add(cb.or(cb.like(cb.lower(root.get("target")), term), cb.like(cb.lower(root.get("moderator")), term), cb.like(cb.lower(root.get("reason")), term)));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        }, PageRequest.of(page - 1, size, Sort.by(Sort.Direction.DESC, "createdAt", "id")));
    }

    @Transactional
    @Scheduled(fixedDelay = 3600000)
    public void cleanup() {
        repository.deleteByCreatedAtBefore(Instant.now().minus(90, ChronoUnit.DAYS));
    }
}
