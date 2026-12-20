package ru.urfu.exchangeProject.service.impl;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.urfu.exchangeProject.dto.complaint.ComplaintCreateRequest;
import ru.urfu.exchangeProject.dto.complaint.ComplaintProcessRequest;
import ru.urfu.exchangeProject.dto.exceptions.ErrorCode;
import ru.urfu.exchangeProject.exception.customEx.NotFoundException;
import ru.urfu.exchangeProject.exception.customEx.news.BadRequestException;
import ru.urfu.exchangeProject.model.chat.Message;
import ru.urfu.exchangeProject.model.complaint.*;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.repository.ComplaintAttachmentRepository;
import ru.urfu.exchangeProject.repository.ComplaintRepository;
import ru.urfu.exchangeProject.service.ComplaintService;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Service
public class ComplaintServiceImpl implements ComplaintService {

    private final ComplaintRepository complaintRepository;
    private final ComplaintAttachmentRepository complaintAttachmentRepository;

    @Autowired
    public ComplaintServiceImpl(
            ComplaintRepository complaintRepository,
            ComplaintAttachmentRepository complaintAttachmentRepository
    ) {
        this.complaintRepository = complaintRepository;
        this.complaintAttachmentRepository = complaintAttachmentRepository;
    }

    @Transactional(readOnly = true)
    @Override
    public Complaint getById(long id){
        return complaintRepository.findById(id)
                .orElseThrow(() -> new NotFoundException(ErrorCode.NOT_FOUND_EXCEPTION));
    }

    @Transactional(readOnly = true)
    @Override
    public Page<Complaint> getAll(ComplaintStatus status, int page, int perPage) {
        Pageable pageable = PageRequest.of(
                page - 1,
                perPage,
                Sort.by(
                        Sort.Order.desc("createdAt"),
                        Sort.Order.desc("id")
                )
        );
        if (status == null) {
            return complaintRepository.findAll(pageable);
        }

        return complaintRepository.findAllByStatus(status, pageable);
    }

    @Transactional(readOnly = true)
    @Override
    public List<ComplaintAttachment> getAttachmentsByComplaintIds(List<Long> complaintIds) {
        if (complaintIds == null || complaintIds.isEmpty()) {
            return List.of();
        }

        return complaintAttachmentRepository.findAllByComplaint_IdIn(complaintIds);
    }

    @Transactional
    @Override
    public Complaint create(ComplaintCreateRequest request, User author, Lot lot, User targetUser, Message targetMessage){
        Complaint complaint = new Complaint();
        complaint.setAuthor(author);
        ComplaintTargetType complaintTargetType = request.targetType();
        complaint.setTargetType(complaintTargetType);
        if(complaintTargetType == ComplaintTargetType.LOT){
            complaint.setTargetLot(lot);
        }
        if(complaintTargetType == ComplaintTargetType.USER){
            complaint.setTargetUser(targetUser);
        }
        if(complaintTargetType == ComplaintTargetType.MESSAGE){
            complaint.setTargetMessage(targetMessage);
        }
        ComplaintReason complaintReason = request.reason();
        complaint.setReason(complaintReason);
        if(complaintReason == ComplaintReason.OTHER){
            String customReason = request.customReason();
            if(customReason == null || customReason.isBlank()){
                throw new BadRequestException();
            }
            complaint.setCustomReason(customReason);
        }
        complaint.setComment(request.comment());
        complaint.setStatus(ComplaintStatus.PENDING);
        complaint.setCreatedAt(Instant.now());

        complaintRepository.save(complaint);

        List<String> attachmentUrls = request.attachmentUrls();
        if(attachmentUrls != null && !attachmentUrls.isEmpty()){
            List<ComplaintAttachment> attachments = createAttachments(attachmentUrls, complaint);
            complaint.setAttachments(attachments);
        }

        return complaintRepository.save(complaint);
    }

    @Transactional
    @Override
    public Complaint process(Complaint complaint, User moderator, ComplaintProcessRequest request){
        ComplaintModeratorDecision decision = request.action();
        if(decision == ComplaintModeratorDecision.ACCEPT){
            complaint.setStatus(ComplaintStatus.ACCEPTED);
        } else {
            complaint.setStatus(ComplaintStatus.REJECTED);
        }

        complaint.setModerator(moderator);
        complaint.setModeratorComment(request.moderatorComment());
        complaint.setProcessedAt(Instant.now());
        return complaintRepository.save(complaint);
    }

    @Transactional(readOnly = true)
    @Override
    public boolean exists(User author, ComplaintReason reason, String customReason, ComplaintTargetType targetType, Long targetId) {
        //TODO: Вынести проверки в контроллер
        if (author == null || reason == null || targetType == null || targetId == null) {
            throw new BadRequestException();
        }
        if (reason == ComplaintReason.OTHER && (customReason == null || customReason.isBlank())) {
            throw new BadRequestException();
        }

        boolean isOther = reason == ComplaintReason.OTHER;
        return switch (targetType) {
            case LOT -> isOther
                    ? complaintRepository.existsByAuthorAndReasonAndCustomReasonAndTargetTypeAndTargetLot_IdAndStatus(
                    author,
                    reason,
                    customReason,
                    targetType,
                    targetId,
                    ComplaintStatus.PENDING
            )
                    : complaintRepository.existsByAuthorAndReasonAndTargetTypeAndTargetLot_IdAndStatus(
                    author,
                    reason,
                    targetType,
                    targetId,
                    ComplaintStatus.PENDING
            );
            case USER -> isOther
                    ? complaintRepository.existsByAuthorAndReasonAndCustomReasonAndTargetTypeAndTargetUser_IdAndStatus(
                    author,
                    reason,
                    customReason,
                    targetType,
                    targetId,
                    ComplaintStatus.PENDING
            )
                    : complaintRepository.existsByAuthorAndReasonAndTargetTypeAndTargetUser_IdAndStatus(
                    author,
                    reason,
                    targetType,
                    targetId,
                    ComplaintStatus.PENDING
            );
            case MESSAGE -> isOther
                    ? complaintRepository.existsByAuthorAndReasonAndCustomReasonAndTargetTypeAndTargetMessage_IdAndStatus(
                    author,
                    reason,
                    customReason,
                    targetType,
                    targetId,
                    ComplaintStatus.PENDING
            )
                    : complaintRepository.existsByAuthorAndReasonAndTargetTypeAndTargetMessage_IdAndStatus(
                    author,
                    reason,
                    targetType,
                    targetId,
                    ComplaintStatus.PENDING
            );
        };
    }

    @Transactional(readOnly = true)
    @Override
    public long countLast24Hours(User author) {
        Instant from = Instant.now().minus(Duration.ofHours(24));
        return complaintRepository.countByAuthorAndCreatedAtGreaterThanEqual(author, from);
    }

    @Transactional
    private List<ComplaintAttachment> createAttachments(List<String> attachmentUrls, Complaint complaint){
        List<ComplaintAttachment> attachments = new ArrayList<>();
        for(String attachmentUrl : attachmentUrls){
            ComplaintAttachment complaintAttachment = new ComplaintAttachment();
            complaintAttachment.setComplaint(complaint);
            complaintAttachment.setUrl(attachmentUrl);
            complaintAttachmentRepository.save(complaintAttachment);
            attachments.add(complaintAttachment);
        }
        return attachments;
    }
}
