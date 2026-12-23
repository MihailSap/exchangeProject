package ru.urfu.exchangeProject.model.complaint;

import jakarta.persistence.*;
import ru.urfu.exchangeProject.model.BaseEntity;
import ru.urfu.exchangeProject.model.chat.Message;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.user.User;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "complaints")
public class Complaint extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "author_id", nullable = false)
    private User author;
    @Enumerated(EnumType.STRING)
    private ComplaintTargetType targetType;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "target_lot_id")
    private Lot targetLot;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "target_user_id")
    private User targetUser;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "target_message_id")
    private Message targetMessage;
    @Enumerated(EnumType.STRING)
    private ComplaintReason reason;
    private String customReason;
    private String comment;
    @Enumerated(EnumType.STRING)
    private ComplaintStatus status;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "moderator_id")
    private User moderator;
    @OneToMany(
            mappedBy = "complaint",
            cascade = CascadeType.ALL,
            orphanRemoval = true
    )
    private List<ComplaintAttachment> attachments = new ArrayList<>();
    private String moderatorComment;
    private Instant createdAt;
    private Instant processedAt;
    private String appliedActions;
    private String messageSnapshot;
    public String getAppliedActions() { return appliedActions; }
    public void setAppliedActions(String appliedActions) { this.appliedActions = appliedActions; }
    public String getMessageSnapshot() { return messageSnapshot; }
    public void setMessageSnapshot(String messageSnapshot) { this.messageSnapshot = messageSnapshot; }

    public User getAuthor() {
        return author;
    }

    public void setAuthor(User author) {
        this.author = author;
    }

    public ComplaintTargetType getTargetType() {
        return targetType;
    }

    public void setTargetType(ComplaintTargetType targetType) {
        this.targetType = targetType;
    }

    public Lot getTargetLot() {
        return targetLot;
    }

    public void setTargetLot(Lot targetLot) {
        this.targetLot = targetLot;
    }

    public User getTargetUser() {
        return targetUser;
    }

    public void setTargetUser(User targetUser) {
        this.targetUser = targetUser;
    }

    public ComplaintReason getReason() {
        return reason;
    }

    public void setReason(ComplaintReason reason) {
        this.reason = reason;
    }

    public String getCustomReason() {
        return customReason;
    }

    public void setCustomReason(String customReason) {
        this.customReason = customReason;
    }

    public String getComment() {
        return comment;
    }

    public void setComment(String comment) {
        this.comment = comment;
    }

    public ComplaintStatus getStatus() {
        return status;
    }

    public void setStatus(ComplaintStatus status) {
        this.status = status;
    }

    public User getModerator() {
        return moderator;
    }

    public void setModerator(User moderator) {
        this.moderator = moderator;
    }

    public String getModeratorComment() {
        return moderatorComment;
    }

    public void setModeratorComment(String moderatorComment) {
        this.moderatorComment = moderatorComment;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getProcessedAt() {
        return processedAt;
    }

    public void setProcessedAt(Instant processedAt) {
        this.processedAt = processedAt;
    }

    public List<ComplaintAttachment> getAttachments() {
        return attachments;
    }

    public void setAttachments(List<ComplaintAttachment> attachments) {
        this.attachments = attachments;
    }

    public Message getTargetMessage() {
        return targetMessage;
    }

    public void setTargetMessage(Message targetMessage) {
        this.targetMessage = targetMessage;
    }
}
