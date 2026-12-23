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
    private final ru.urfu.exchangeProject.repository.UserRepository userRepository;
    private final ru.urfu.exchangeProject.service.FileService fileService;
    private final ComplaintAttachmentRepository complaintAttachmentRepository;

    @Autowired
    public ComplaintServiceImpl(
            ComplaintRepository complaintRepository,
            ComplaintAttachmentRepository complaintAttachmentRepository, ru.urfu.exchangeProject.repository.UserRepository userRepository,
            ru.urfu.exchangeProject.service.FileService fileService
    ) {
        this.complaintRepository = complaintRepository;
        this.userRepository = userRepository;
        this.fileService = fileService;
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
    public Page<Complaint> getAll(ComplaintStatus status, ComplaintTargetType type, int page, int perPage) {
        Pageable pageable = PageRequest.of(
                page - 1,
                perPage,
                Sort.by(
                        Sort.Order.desc("createdAt"),
                        Sort.Order.desc("id")
                )
        );
        if (type != null) return status == null ? complaintRepository.findAllByTargetType(type, pageable) : complaintRepository.findAllByTargetTypeAndStatus(type, status, pageable);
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
        userRepository.findForUpdate(author.getId()).orElseThrow(() -> new NotFoundException(ErrorCode.NOT_FOUND_EXCEPTION));
        Long targetId = lot != null ? lot.getId() : targetUser != null ? targetUser.getId() : targetMessage.getId();
        if (exists(author, request.reason(), request.customReason(), request.targetType(), targetId)) throw new BadRequestException();
        if (countLast24Hours(author) >= 10) throw new ru.urfu.exchangeProject.exception.customEx.news.RateLimitExceededException("Можно подать не более 10 жалоб за сутки");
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
            if (targetMessage.getSender().getId().equals(author.getId()) || (!targetMessage.getChat().getInitiator().getId().equals(author.getId())
                    && !targetMessage.getChat().getRecipient().getId().equals(author.getId()))) throw new ru.urfu.exchangeProject.exception.globalEx.ForbiddenException(ErrorCode.ACCESS_DENIED);
            complaint.setTargetMessage(targetMessage);
            complaint.setMessageSnapshot(targetMessage.getText());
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
        if (attachmentUrls != null && !attachmentUrls.isEmpty()) throw new BadRequestException();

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
        complaint.setAppliedActions(request.actions() == null ? "" : request.actions().stream().map(action -> action.type().name()).distinct().collect(java.util.stream.Collectors.joining(",")));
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
    @Override
    public Complaint getForUpdate(long id) {
        return complaintRepository.findForUpdate(id).orElseThrow(() -> new NotFoundException(ErrorCode.NOT_FOUND_EXCEPTION));
    }

    @Transactional(readOnly = true)
    @Override
    public java.util.Map<String, Long> counts(ComplaintStatus status) {
        java.util.Map<String, Long> result = new java.util.LinkedHashMap<>();
        for (ComplaintTargetType type : ComplaintTargetType.values()) {
            result.put(type.name(), status == null ? complaintRepository.countByTargetType(type) : complaintRepository.countByTargetTypeAndStatus(type, status));
        }
        return result;
    }

    @Transactional
    @Override
    public void attach(Complaint complaint, List<org.springframework.web.multipart.MultipartFile> files) {
        if (files == null) return;
        if (files.size() > 5) throw new BadRequestException();
        for (org.springframework.web.multipart.MultipartFile file : files) {
            ComplaintAttachment attachment = new ComplaintAttachment();
            attachment.setComplaint(complaint);
            attachment.setUrl(fileService.savePrivate(file));
            complaintAttachmentRepository.save(attachment);
            complaint.getAttachments().add(attachment);
        }
    }

    @Transactional(readOnly = true)
    @Override
    public ComplaintAttachment getAttachment(long id, User viewer) {
        ComplaintAttachment attachment = complaintAttachmentRepository.findById(id).orElseThrow(() -> new NotFoundException(ErrorCode.NOT_FOUND_EXCEPTION));
        if (!attachment.getComplaint().getAuthor().getId().equals(viewer.getId()) && !(viewer.getRole() == ru.urfu.exchangeProject.model.user.Role.ADMIN && viewer.getStatus() != ru.urfu.exchangeProject.model.user.UserStatus.FROZEN))
            throw new ru.urfu.exchangeProject.exception.globalEx.ForbiddenException(ErrorCode.ACCESS_DENIED);
        return attachment;
    }
}
