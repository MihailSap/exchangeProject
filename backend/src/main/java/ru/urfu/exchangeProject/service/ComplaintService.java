package ru.urfu.exchangeProject.service;

import org.springframework.data.domain.Page;
import ru.urfu.exchangeProject.dto.complaint.ComplaintCreateRequest;
import ru.urfu.exchangeProject.dto.complaint.ComplaintProcessRequest;
import ru.urfu.exchangeProject.model.chat.Message;
import ru.urfu.exchangeProject.model.complaint.Complaint;
import ru.urfu.exchangeProject.model.complaint.ComplaintReason;
import ru.urfu.exchangeProject.model.complaint.ComplaintStatus;
import ru.urfu.exchangeProject.model.complaint.ComplaintTargetType;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.user.User;

public interface ComplaintService {
    Complaint getById(long id);
    Page<Complaint> getAll(ComplaintStatus status, int page, int perPage);
    Complaint create(ComplaintCreateRequest request, User author, Lot lot, User targetUser, Message targetMessage);
    Complaint process(Complaint complaint, User moderator, ComplaintProcessRequest request);
    boolean exists(
            User author,
            ComplaintReason reason,
            String customReason,
            ComplaintTargetType targetType,
            Long targetId
    );
    long countLast24Hours(User author);
}
