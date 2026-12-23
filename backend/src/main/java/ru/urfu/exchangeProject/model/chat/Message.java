package ru.urfu.exchangeProject.model.chat;

import jakarta.persistence.*;
import ru.urfu.exchangeProject.model.BaseEntity;
import ru.urfu.exchangeProject.model.user.User;

import java.time.Instant;

@Entity
@Table(name = "messages")
public class Message extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "chat_id", nullable = false)
    private Chat chat;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "sender_id", nullable = false)
    private User sender;
    private String text;
    private Instant createdAt;
    private Instant editedAt;
    private Instant deletedAt;
    private Instant readAt;
    private Long changedLotId;
    @ElementCollection
    @CollectionTable(name = "message_photos", joinColumns = @JoinColumn(name = "message_id"))
    @Column(name = "file_name")
    @OrderColumn(name = "position")
    private java.util.List<String> photos = new java.util.ArrayList<>();
    public java.util.List<String> getPhotos() { return photos; }
    public Long getChangedLotId() { return changedLotId; }
    public void setChangedLotId(Long changedLotId) { this.changedLotId = changedLotId; }

    public Chat getChat() {
        return chat;
    }

    public void setChat(Chat chat) {
        this.chat = chat;
    }

    public User getSender() {
        return sender;
    }

    public void setSender(User sender) {
        this.sender = sender;
    }

    public String getText() {
        return text;
    }

    public void setText(String text) {
        this.text = text;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getEditedAt() {
        return editedAt;
    }

    public void setEditedAt(Instant editedAt) {
        this.editedAt = editedAt;
    }

    public Instant getDeletedAt() {
        return deletedAt;
    }

    public void setDeletedAt(Instant deletedAt) {
        this.deletedAt = deletedAt;
    }

    public Instant getReadAt() {
        return readAt;
    }

    public void setReadAt(Instant readAt) {
        this.readAt = readAt;
    }
}
