package ru.urfu.exchangeProject.model.user;

import jakarta.persistence.*;
import ru.urfu.exchangeProject.model.BaseEntity;
import ru.urfu.exchangeProject.model.chat.Chat;
import ru.urfu.exchangeProject.model.chat.Message;
import ru.urfu.exchangeProject.model.jwt.RefreshToken;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.notification.Notification;
import ru.urfu.exchangeProject.model.notification.NotificationsSettings;
import ru.urfu.exchangeProject.model.review.Review;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "users")
public class User extends BaseEntity {

    private String email;
    private String password;
    private String name;
    private String avatarUrl;
    private String region;
    private String contacts;
    private boolean emailConfirmed;
    @Enumerated(EnumType.STRING)
    private UserStatus status;
    private String frozenReason;
    private Instant frozenAt;
    private Long frozenById;
    public Long getFrozenById() { return frozenById; }
    public void setFrozenById(Long frozenById) { this.frozenById = frozenById; }
    private Instant createdAt;
    private Instant updatedAt;
    private Instant deletedAt;
    @Column(updatable = false)
    private Role role;
    private String passwordResetToken;
    private LocalDateTime passwordResetTokenExpiresAt;
    @OneToOne(mappedBy = "user", cascade = CascadeType.ALL, orphanRemoval = true)
    private RefreshToken refreshToken;
    @OneToMany(mappedBy = "user")
    private List<Lot> lots = new ArrayList<>();
    @OneToMany(mappedBy = "recipient", fetch = FetchType.LAZY)
    private List<Review> receivedReviews = new ArrayList<>();
    @OneToMany(mappedBy = "author", fetch = FetchType.LAZY)
    private List<Review> writtenReviews = new ArrayList<>();
    @OneToMany(mappedBy = "user", fetch = FetchType.LAZY)
    private List<Notification> notifications = new ArrayList<>();
    @OneToOne(mappedBy = "user", fetch = FetchType.LAZY)
    private NotificationsSettings notificationsSettings;
    @OneToMany(mappedBy = "initiator", fetch = FetchType.LAZY)
    private List<Chat> initiatedChats = new ArrayList<>();
    @OneToMany(mappedBy = "recipient", fetch = FetchType.LAZY)
    private List<Chat> receivedChats = new ArrayList<>();
    @OneToMany(mappedBy = "sender", fetch = FetchType.LAZY)
    private List<Message> sentMessages = new ArrayList<>();
    private String emailConfirmationToken;
    private Instant emailConfirmationTokenExpiry;
    private Instant emailConfirmationLastSentAt;

    public User(String name, String email, String password, Role role) {
        this.name = name;
        this.email = email;
        this.password = password;
        this.role = role;
    }

    public User() {
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public String getPassword() {
        return password;
    }

    public void setPassword(String password) {
        this.password = password;
    }

    public Role getRole() {
        return role;
    }

    public void setRole(Role role) {
        this.role = role;
    }

    public RefreshToken getRefreshToken() {
        return refreshToken;
    }

    public void setRefreshToken(RefreshToken refreshToken) {
        this.refreshToken = refreshToken;
    }

    public String getContacts() {
        return contacts;
    }

    public void setContacts(String contacts) {
        this.contacts = contacts;
    }

    public UserStatus getStatus() {
        return status;
    }

    public void setStatus(UserStatus status) {
        this.status = status;
    }

    public String getFrozenReason() {
        return frozenReason;
    }

    public void setFrozenReason(String frozenReason) {
        this.frozenReason = frozenReason;
    }

    public Instant getFrozenAt() {
        return frozenAt;
    }

    public void setFrozenAt(Instant frozenAt) {
        this.frozenAt = frozenAt;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }

    public Instant getDeletedAt() {
        return deletedAt;
    }

    public void setDeletedAt(Instant deletedAt) {
        this.deletedAt = deletedAt;
    }

    public boolean isEmailConfirmed() {
        return emailConfirmed;
    }

    public void setEmailConfirmed(boolean emailConfirmed) {
        this.emailConfirmed = emailConfirmed;
    }

    public String getRegion() {
        return region;
    }

    public void setRegion(String region) {
        this.region = region;
    }

    public String getAvatarUrl() {
        return avatarUrl;
    }

    public void setAvatarUrl(String avatarUrl) {
        this.avatarUrl = avatarUrl;
    }

    public String getPasswordResetToken() {
        return passwordResetToken;
    }

    public void setPasswordResetToken(String passwordResetToken) {
        this.passwordResetToken = passwordResetToken;
    }

    public LocalDateTime getPasswordResetTokenExpiresAt() {
        return passwordResetTokenExpiresAt;
    }

    public void setPasswordResetTokenExpiresAt(LocalDateTime passwordResetTokenExpiresAt) {
        this.passwordResetTokenExpiresAt = passwordResetTokenExpiresAt;
    }

    public List<Lot> getLots() {
        return lots;
    }

    public void setLots(List<Lot> lots) {
        this.lots = lots;
    }

    public String getEmailConfirmationToken() {
        return emailConfirmationToken;
    }

    public void setEmailConfirmationToken(String emailConfirmationToken) {
        this.emailConfirmationToken = emailConfirmationToken;
    }

    public Instant getEmailConfirmationTokenExpiry() {
        return emailConfirmationTokenExpiry;
    }

    public void setEmailConfirmationTokenExpiry(Instant emailConfirmationTokenExpiry) {
        this.emailConfirmationTokenExpiry = emailConfirmationTokenExpiry;
    }

    public Instant getEmailConfirmationLastSentAt() {
        return emailConfirmationLastSentAt;
    }

    public void setEmailConfirmationLastSentAt(Instant emailConfirmationLastSentAt) {
        this.emailConfirmationLastSentAt = emailConfirmationLastSentAt;
    }

    public List<Review> getReceivedReviews() {
        return receivedReviews;
    }

    public void setReceivedReviews(List<Review> receivedReviews) {
        this.receivedReviews = receivedReviews;
    }

    public List<Review> getWrittenReviews() {
        return writtenReviews;
    }

    public void setWrittenReviews(List<Review> writtenReviews) {
        this.writtenReviews = writtenReviews;
    }

    public List<Notification> getNotifications() {
        return notifications;
    }

    public void setNotifications(List<Notification> notifications) {
        this.notifications = notifications;
    }

    public NotificationsSettings getNotificationsSettings() {
        return notificationsSettings;
    }

    public void setNotificationsSettings(NotificationsSettings notificationsSettings) {
        this.notificationsSettings = notificationsSettings;
    }

    public List<Chat> getInitiatedChats() {
        return initiatedChats;
    }

    public void setInitiatedChats(List<Chat> initiatedChats) {
        this.initiatedChats = initiatedChats;
    }

    public List<Chat> getReceivedChats() {
        return receivedChats;
    }

    public void setReceivedChats(List<Chat> receivedChats) {
        this.receivedChats = receivedChats;
    }

    public List<Message> getSentMessages() {
        return sentMessages;
    }

    public void setSentMessages(List<Message> sentMessages) {
        this.sentMessages = sentMessages;
    }
}
