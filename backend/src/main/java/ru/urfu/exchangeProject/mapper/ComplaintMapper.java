package ru.urfu.exchangeProject.mapper;

import org.springframework.stereotype.Component;
import ru.urfu.exchangeProject.dto.complaint.ComplaintResponse;
import ru.urfu.exchangeProject.model.chat.Chat;
import ru.urfu.exchangeProject.model.chat.Message;
import ru.urfu.exchangeProject.model.complaint.Complaint;
import ru.urfu.exchangeProject.model.complaint.ComplaintAttachment;
import ru.urfu.exchangeProject.model.complaint.ComplaintModeratorDecision;
import ru.urfu.exchangeProject.model.complaint.ComplaintStatus;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.user.User;

import java.util.List;

@Component
public class ComplaintMapper {

    public ComplaintResponse.Item mapToComplaintResponse(
            Complaint complaint,
            List<ComplaintAttachment> attachments
    ) {
        return new ComplaintResponse.Item(
                complaint.getId(),
                complaint.getTargetType(),
                mapToUserInfo(complaint.getAuthor()),
                mapToLotInfo(complaint.getTargetLot()),
                mapToUserInfo(complaint.getTargetUser()),
                mapToMessageInfo(complaint.getTargetMessage(), complaint.getMessageSnapshot(), complaint.getId()),
                complaint.getReason(),
                complaint.getCustomReason(),
                complaint.getComment(),
                attachments.stream()
                        .map(this::mapToAttachmentInfo)
                        .toList(),
                complaint.getStatus(),
                complaint.getCreatedAt(),
                complaint.getProcessedAt(),
                mapToUserInfo(complaint.getModerator()),
                mapToModeratorDecision(complaint.getStatus()),
                complaint.getModeratorComment(),
                complaint.getAppliedActions() == null || complaint.getAppliedActions().isBlank() ? List.of() : List.of(complaint.getAppliedActions().split(","))
        );
    }

    private ComplaintResponse.UserInfo mapToUserInfo(User user) {
        if (user == null) {
            return null;
        }

        return new ComplaintResponse.UserInfo(
                user.getId(),
                user.getName(),
                user.getAvatarUrl(),
                user.getRegion()
        );
    }

    private ComplaintResponse.LotInfo mapToLotInfo(Lot lot) {
        if (lot == null) {
            return null;
        }

        return new ComplaintResponse.LotInfo(
                lot.getId(),
                lot.getTitle(),
                lot.getDescription(),
                lot.getType(),
                lot.getRegion(),
                mapToUserInfo(lot.getUser())
        );
    }

    private ComplaintResponse.MessageInfo mapToMessageInfo(Message message, String snapshot, Long complaintId) {
        if (message == null) {
            return null;
        }

        return new ComplaintResponse.MessageInfo(
                message.getId(),
                snapshot == null ? message.getText() : snapshot,
                message.getCreatedAt(),
                message.getEditedAt(),
                mapToUserInfo(message.getSender()),
                mapToChatInfo(message.getChat()),
                java.util.stream.IntStream.range(0, message.getPhotos().size()).mapToObj(index -> new ComplaintResponse.AttachmentInfo((long) index + 1, "/complaints/" + complaintId + "/message-photos/" + index)).toList()
        );
    }

    private ComplaintResponse.ChatInfo mapToChatInfo(Chat chat) {
        if (chat == null) {
            return null;
        }

        return new ComplaintResponse.ChatInfo(
                chat.getId(),
                mapToUserInfo(chat.getInitiator()),
                mapToUserInfo(chat.getRecipient()),
                mapToLotInfo(chat.getLot()),
                chat.getCreatedAt()
        );
    }

    private ComplaintResponse.AttachmentInfo mapToAttachmentInfo(
            ComplaintAttachment attachment
    ) {
        return new ComplaintResponse.AttachmentInfo(
                attachment.getId(),
                "/complaints/attachments/" + attachment.getId()
        );
    }

    private ComplaintModeratorDecision mapToModeratorDecision(
            ComplaintStatus status
    ) {
        if (status == null) {
            return null;
        }

        return switch (status) {
            case ACCEPTED -> ComplaintModeratorDecision.ACCEPT;
            case REJECTED -> ComplaintModeratorDecision.REJECT;
            default -> null;
        };
    }
}