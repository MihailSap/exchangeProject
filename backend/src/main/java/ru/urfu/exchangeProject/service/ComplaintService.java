package ru.urfu.exchangeProject.service;

import org.springframework.data.domain.Page;
import ru.urfu.exchangeProject.dto.complaint.ComplaintCreateRequest;
import ru.urfu.exchangeProject.dto.complaint.ComplaintProcessRequest;
import ru.urfu.exchangeProject.model.chat.Message;
import ru.urfu.exchangeProject.model.complaint.*;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.user.User;

import java.util.List;

public interface ComplaintService {
    Complaint getById(long id);
    Page<Complaint> getAll(ComplaintStatus status, ComplaintTargetType type, int page, int perPage);
    Complaint getForUpdate(long id);
    java.util.Map<String, Long> counts(ComplaintStatus status);
    void attach(Complaint complaint, List<org.springframework.web.multipart.MultipartFile> files);
    ComplaintAttachment getAttachment(long id, User viewer);
    List<ComplaintAttachment> getAttachmentsByComplaintIds(List<Long> complaintIds);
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
