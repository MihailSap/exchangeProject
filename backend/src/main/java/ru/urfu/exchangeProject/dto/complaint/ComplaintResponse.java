package ru.urfu.exchangeProject.dto.complaint;

import ru.urfu.exchangeProject.model.complaint.ComplaintModeratorDecision;
import ru.urfu.exchangeProject.model.complaint.ComplaintReason;
import ru.urfu.exchangeProject.model.complaint.ComplaintStatus;
import ru.urfu.exchangeProject.model.complaint.ComplaintTargetType;
import ru.urfu.exchangeProject.model.lot.LotType;

import java.time.Instant;
import java.util.List;

public record ComplaintResponse(
        List<Item> complaints,
        Meta meta
) {

    public record Item(
            Long id,
            ComplaintTargetType targetType,
            UserInfo author,
            LotInfo targetLot,
            UserInfo targetUser,
            MessageInfo targetMessage,
            ComplaintReason reason,
            String customReason,
            String comment,
            List<AttachmentInfo> attachments,
            ComplaintStatus status,
            Instant createdAt,
            Instant processedAt,
            UserInfo moderator,
            ComplaintModeratorDecision moderatorDecision,
            String moderatorComment,
            List<String> appliedActions
    ) {
    }

    public record UserInfo(
            Long id,
            String name,
            String avatarUrl,
            String region
    ) {
    }

    public record LotInfo(
            Long id,
            String title,
            String description,
            LotType type,
            String region,
            UserInfo owner
    ) {
    }

    public record MessageInfo(
            Long id,
            String text,
            Instant createdAt,
            Instant editedAt,
            UserInfo author,
            ChatInfo chat,
            List<AttachmentInfo> photos
    ) {
    }

    public record ChatInfo(
            Long id,
            UserInfo initiator,
            UserInfo recipient,
            LotInfo lot,
            Instant createdAt
    ) {
    }

    public record AttachmentInfo(
            Long id,
            String url
    ) {
    }

    public record Meta(
            int page,
            int perPage,
            long total,
            java.util.Map<String, Long> typeCounts,
            java.util.Map<String, Long> pendingCounts
    ) {
    }
}