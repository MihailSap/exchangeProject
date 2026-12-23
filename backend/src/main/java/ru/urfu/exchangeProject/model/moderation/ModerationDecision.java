package ru.urfu.exchangeProject.model.moderation;

import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import ru.urfu.exchangeProject.model.BaseEntity;
import java.time.Instant;

@Entity
@Table(name = "moderation_decisions")
public class ModerationDecision extends BaseEntity {
    private String action;
    private String target;
    private Long targetId;
    private String href;
    private String reason;
    private String moderator;
    private Long moderatorId;
    private Instant createdAt;

    public ModerationDecision() {}
    public ModerationDecision(String action, String target, Long targetId, String href, String reason, String moderator, Long moderatorId) {
        this.action = action;
        this.target = target;
        this.targetId = targetId;
        this.href = href;
        this.reason = reason;
        this.moderator = moderator;
        this.moderatorId = moderatorId;
        this.createdAt = Instant.now();
    }
    public String getAction() { return action; }
    public String getTarget() { return target; }
    public Long getTargetId() { return targetId; }
    public String getHref() { return href; }
    public String getReason() { return reason; }
    public String getModerator() { return moderator; }
    public Long getModeratorId() { return moderatorId; }
    public Instant getCreatedAt() { return createdAt; }
}
