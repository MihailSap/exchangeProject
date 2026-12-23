package ru.urfu.exchangeProject.service;

import org.springframework.data.domain.Page;
import ru.urfu.exchangeProject.model.notification.Notification;
import ru.urfu.exchangeProject.model.notification.NotificationPriority;
import ru.urfu.exchangeProject.model.notification.NotificationType;
import ru.urfu.exchangeProject.model.user.User;

import java.util.List;

public interface NotificationService {
    Notification getById(Long id);
    Notification create(
            User user,
            NotificationType type,
            NotificationPriority priority,
            String title,
            String text,
            String link
    );
    List<Notification> getUnreadByUser(User user);
    void readNotifications(List<Notification> notifications);
    Page<Notification> getNotificationsByUser(
            User user,
            Boolean isRead,
            String type,
            int page,
            int perPage
    );
    long getUnreadCount(User user);
    List<Notification> pendingWarnings(User user);
    void acknowledge(Long id, User user);
    void remove(Long id, User user);
    void clear(User user);
}
