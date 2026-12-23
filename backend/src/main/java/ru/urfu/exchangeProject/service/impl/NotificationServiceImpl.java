package ru.urfu.exchangeProject.service.impl;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.urfu.exchangeProject.dto.exceptions.ErrorCode;
import ru.urfu.exchangeProject.exception.customEx.NotFoundException;
import ru.urfu.exchangeProject.exception.customEx.news.BadRequestException;
import ru.urfu.exchangeProject.model.notification.Notification;
import ru.urfu.exchangeProject.model.notification.NotificationPriority;
import ru.urfu.exchangeProject.model.notification.NotificationType;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.repository.NotificationRepository;
import ru.urfu.exchangeProject.repository.NotificationsSettingsRepository;
import ru.urfu.exchangeProject.model.notification.NotificationsSettings;
import ru.urfu.exchangeProject.exception.globalEx.ForbiddenException;
import org.springframework.scheduling.annotation.Scheduled;
import java.time.temporal.ChronoUnit;
import ru.urfu.exchangeProject.service.NotificationService;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import jakarta.persistence.criteria.Predicate;

@Service
public class NotificationServiceImpl implements NotificationService {

    private static final int MAX_TITLE_LENGTH = 200;

    private final NotificationRepository notificationRepository;
    private final AccountEvents events;
    private final NotificationsSettingsRepository settingsRepository;
    private static final List<NotificationType> WARNINGS = List.of(NotificationType.MODERATOR_WARNING, NotificationType.MODERATOR_ALARM);

    @Autowired
    public NotificationServiceImpl(NotificationRepository notificationRepository, NotificationsSettingsRepository settingsRepository, AccountEvents events) {
        this.notificationRepository = notificationRepository;
        this.settingsRepository = settingsRepository;
        this.events = events;
    }

    @Transactional
    @Override
    public Notification create(
            User user, NotificationType type, NotificationPriority priority, String title, String text, String link) {
        events.publish(user.getId());
        if (!shouldDeliver(user, type, priority)) {
            return null;
        }
        Instant now = Instant.now();
        String groupKey = type == NotificationType.NEW_MESSAGE && link != null && link.startsWith("/chats?chat=")
                ? link.split("&", 2)[0] : null;
        Notification notification = groupKey == null ? new Notification() : notificationRepository
                .findFirstByUserAndGroupKeyAndIsReadFalseAndExpiresAtAfterOrderByIdDesc(user, groupKey, now)
                .orElseGet(Notification::new);
        if (notification.getId() != null) {
            notification.setGroupCount(notification.getGroupCount() + 1);
            title = "Пришло несколько новых сообщений";
            text = "Пришло несколько новых сообщений";
        }
        notification.setGroupKey(groupKey);
        notification.setUser(user);
        notification.setType(type);
        notification.setPriority(priority);
        notification.setTitle(limitTitle(title));
        notification.setText(text);
        notification.setLink(link);
        notification.setRead(false);
        notification.setCreatedAt(now);
        notification.setExpiresAt(WARNINGS.contains(type) ? null : now.plus(7, ChronoUnit.DAYS));

        return notificationRepository.save(notification);
    }

    @Transactional(readOnly = true)
    @Override
    public Notification getById(Long id){
        return notificationRepository.findById(id)
                .orElseThrow(() -> new NotFoundException(ErrorCode.NOTIFICATION_NOT_FOUND));
    }

    @Transactional(readOnly = true)
    @Override
    public List<Notification> getUnreadByUser(User user) {
        return notificationRepository.findActualUnreadByUser(
                user,
                Instant.now()
        );
    }

    @Transactional
    @Override
    public void readNotifications(List<Notification> notifications){
        for(Notification notification : notifications){
            notification.setRead(true);
        }
        notificationRepository.saveAll(notifications);
        notifications.stream().map(notification -> notification.getUser().getId()).distinct().forEach(events::publish);
    }

    @Transactional(readOnly = true)
    @Override
    public Page<Notification> getNotificationsByUser(
            User user,
            Boolean isRead,
            String type,
            int page,
            int perPage
    ) {
        if (page < 1 || perPage < 1 || perPage > 100) {
            throw new BadRequestException();
        }

        Instant now = Instant.now();

        type = type != null ? type.trim() : null;

        if (type != null && type.isBlank()) {
            type = null;
        }

        String notificationType = type != null
                ? type.toLowerCase(Locale.ROOT)
                : null;

        Specification<Notification> specification = (root, query, criteriaBuilder) -> {
            List<Predicate> predicates = new ArrayList<>();

            predicates.add(
                    criteriaBuilder.equal(root.get("user"), user)
            );

            if (isRead != null) {
                predicates.add(
                        criteriaBuilder.equal(root.get("isRead"), isRead)
                );
            }

            if (notificationType != null) {
                predicates.add(
                        criteriaBuilder.equal(
                                criteriaBuilder.lower(root.get("type").as(String.class)),
                                notificationType
                        )
                );
            }

            predicates.add(
                    criteriaBuilder.or(
                            criteriaBuilder.isNull(root.get("expiresAt")),
                            criteriaBuilder.greaterThan(
                                    root.<Instant>get("expiresAt"),
                                    now
                            )
                    )
            );

            return criteriaBuilder.and(predicates.toArray(new Predicate[0]));
        };

        Pageable pageable = PageRequest.of(
                page - 1,
                perPage,
                Sort.by(
                        Sort.Order.desc("createdAt"),
                        Sort.Order.desc("id")
                )
        );

        return notificationRepository.findAll(specification, pageable);
    }

    @Transactional(readOnly = true)
    @Override
    public long getUnreadCount(User user) {
        return notificationRepository.countActualUnreadByUser(
                user,
                Instant.now()
        );
    }

    private boolean shouldDeliver(User user, NotificationType type, NotificationPriority priority) {
        if (WARNINGS.contains(type) || type == NotificationType.ACCOUNT_FREEZE
                || type == NotificationType.ACCOUNT_UNFREEZE || type == NotificationType.REJECT_LOT_MODERATOR) {
            return true;
        }
        NotificationsSettings settings = settingsRepository.findByUser(user).orElse(null);
        if (settings == null) return true;
        return switch (type) {
            case NEW_OFFER, OFFER_ACCEPTED, OFFER_REJECTED -> settings.isNewOffers();
            case NEW_MESSAGE -> settings.isChatMessages();
            case NEW_REVIEW -> settings.isReviews();
            default -> priority != NotificationPriority.INFO || settings.isInfo();
        };
    }

    @Transactional(readOnly = true)
    @Override
    public List<Notification> pendingWarnings(User user) {
        return notificationRepository.findByUserAndTypeInAndAcknowledgedAtIsNullOrderByCreatedAtAscIdAsc(user, WARNINGS);
    }

    @Transactional
    @Override
    public void acknowledge(Long id, User user) {
        Notification notification = getById(id);
        validateOwner(notification, user);
        if (!WARNINGS.contains(notification.getType())) throw new BadRequestException();
        if (notification.getAcknowledgedAt() == null) {
            Instant now = Instant.now();
            notification.setAcknowledgedAt(now);
            notification.setExpiresAt(now.plus(7, ChronoUnit.DAYS));
            notification.setRead(true);
        }
        events.publish(user.getId());
    }

    @Transactional
    @Override
    public void remove(Long id, User user) {
        Notification notification = getById(id);
        validateOwner(notification, user);
        if (notification.isPendingWarning()) throw new BadRequestException();
        notificationRepository.delete(notification);
        events.publish(user.getId());
    }

    @Transactional
    @Override
    public void clear(User user) {
        notificationRepository.clear(user, WARNINGS);
        events.publish(user.getId());
    }

    private void validateOwner(Notification notification, User user) {
        if (!notification.getUser().getId().equals(user.getId())) throw new ForbiddenException(ErrorCode.ACCESS_DENIED);
    }

    @Transactional
    @Scheduled(fixedDelay = 60000)
    public void deleteExpired() {
        notificationRepository.deleteExpired(Instant.now());
    }

    private static String limitTitle(String title) {
        if (title == null || title.codePointCount(0, title.length()) <= MAX_TITLE_LENGTH) {
            return title;
        }

        int endIndex = title.offsetByCodePoints(0, MAX_TITLE_LENGTH - 3);
        return title.substring(0, endIndex) + "...";
    }
}
