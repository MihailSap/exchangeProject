package ru.urfu.exchangeProject.dto.complaint;

import ru.urfu.exchangeProject.dto.lot.LotResponse;
import ru.urfu.exchangeProject.dto.user.UserShortResponse;
import ru.urfu.exchangeProject.model.complaint.ComplaintReason;
import ru.urfu.exchangeProject.model.complaint.ComplaintStatus;
import ru.urfu.exchangeProject.model.complaint.ComplaintTargetType;

import java.time.Instant;
import java.util.List;

public record ComplaintResponse(
        UserShortResponse author,
        ComplaintTargetType targetType,
        LotResponse lot,
        UserShortResponse targetUser,
        ComplaintReason reason,
        String customReason,
        String comment,
        ComplaintStatus status,
        UserShortResponse moderator,
        List<ComplaintAttachmentResponse> attachments,
        String moderatorComment,
        Instant createdAt,
        Instant processedAt
) {
}
