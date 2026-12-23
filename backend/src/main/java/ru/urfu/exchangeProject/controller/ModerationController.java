package ru.urfu.exchangeProject.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Max;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import ru.urfu.exchangeProject.PathsConstants;
import ru.urfu.exchangeProject.dto.BaseResponse;
import ru.urfu.exchangeProject.dto.complaint.ComplaintModeratorActionRequest;
import ru.urfu.exchangeProject.dto.complaint.ComplaintProcessRequest;
import ru.urfu.exchangeProject.dto.complaint.ComplaintResponse;
import ru.urfu.exchangeProject.dto.exceptions.ErrorCode;
import ru.urfu.exchangeProject.dto.lot.LotListResponse;
import ru.urfu.exchangeProject.dto.lot.LotResponse;
import ru.urfu.exchangeProject.dto.moderation.RejectRequest;
import ru.urfu.exchangeProject.dto.moderation.RejectResponse;
import ru.urfu.exchangeProject.exception.customEx.news.BadRequestException;
import ru.urfu.exchangeProject.exception.customEx.news.LotNotFoundException;
import ru.urfu.exchangeProject.exception.globalEx.ConflictException;
import ru.urfu.exchangeProject.mapper.ComplaintMapper;
import ru.urfu.exchangeProject.mapper.LotMapper;
import ru.urfu.exchangeProject.model.complaint.*;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.lot.LotStatus;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.service.*;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Tag(name = "Модерация")
@SecurityRequirement(name = "bearerAuth")
@PreAuthorize("hasAuthority('ADMIN')")
@RestController
@RequestMapping(PathsConstants.ROOT + PathsConstants.MODERATION)
public class ModerationController {

    private final LotService lotService;
    private final ru.urfu.exchangeProject.service.OfferService offerService;
    private final LotMapper lotMapper;
    private final ReviewService reviewService;
    private final ComplaintService complaintService;
    private final UserService userService;
    private final AuthService authService;
    private final ComplaintMapper complaintMapper;
    private final ru.urfu.exchangeProject.service.impl.ModerationAuditService audit;

    @Autowired
    public ModerationController(
            LotService lotService, ru.urfu.exchangeProject.service.OfferService offerService,
            LotMapper lotMapper,
            ReviewService reviewService,
            ComplaintService complaintService,
            UserService userService,
            AuthService authService,
            ComplaintMapper complaintMapper, ru.urfu.exchangeProject.service.impl.ModerationAuditService audit
    ) {
        this.lotService = lotService;
        this.offerService = offerService;
        this.lotMapper = lotMapper;
        this.reviewService = reviewService;
        this.complaintService = complaintService;
        this.userService = userService;
        this.authService = authService;
        this.complaintMapper = complaintMapper;
        this.audit = audit;
    }

    @Operation(description = "Получение списка лотов на модерации")
    @GetMapping("/lots")
    public LotListResponse getModerationLots(
            @RequestParam(defaultValue = "1")
            @Min(1) int page,
            @RequestParam(name = "per_page", defaultValue = "20")
            @Min(1) @Max(100) int perPage
    ) {
        Page<Lot> lotPage = lotService.getModerationLots(page, perPage);

        List<LotResponse> lotResponses = lotPage
                .map(lot -> lotMapper.mapToLotResponse(lot, reviewService.getReviewStatistics(lot.getUser().getId())))
                .getContent();

        return new LotListResponse(
                lotResponses, new LotListResponse.Meta(page, perPage, lotPage.getTotalElements()));
    }

    @Operation(description = "Одобрение лота")
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    @PostMapping("/lots/{lotId}/approve")
    public void approve(@PathVariable("lotId") Long lotId, @RequestBody ru.urfu.exchangeProject.dto.moderation.ApproveRequest request) throws LotNotFoundException {
        Lot lot = lotService.getForUpdate(lotId);
        if(lot.getStatus() != LotStatus.MODERATION || request.revision() == null || request.revision() != lot.getRevision()){
            throw new ru.urfu.exchangeProject.exception.customEx.news.LotConflictException();
        }
        lotService.approve(lot);
        audit.record(authService.getAuthenticatedUser(), "Одобрение лота", lotId, lot.getTitle(), "/lots/" + lotId, null);
    }

    @Operation(description = "Отклонение лота")
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    @PostMapping("/lots/{lotId}/reject")
    public BaseResponse<RejectResponse> reject(@PathVariable("lotId") Long lotId, @RequestBody @Valid RejectRequest request) throws LotNotFoundException {
        Lot lot = lotService.getForUpdate(lotId);
        if(lot.getStatus() != LotStatus.MODERATION || request.revision() == null || request.revision() != lot.getRevision()){
            throw new ru.urfu.exchangeProject.exception.customEx.news.LotConflictException();
        }
        String rejectReason = request.reason().trim();
        lotService.reject(lot, rejectReason);
        audit.record(authService.getAuthenticatedUser(), "Отклонение лота", lotId, lot.getTitle(), "/lots/" + lotId, rejectReason);
        return new BaseResponse<>(new RejectResponse(rejectReason));
    }

    @PostMapping("/lots/{id}/restore")
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    public void restore(@PathVariable Long id, @RequestBody ru.urfu.exchangeProject.dto.moderation.ApproveRequest request) throws LotNotFoundException {
        Lot lot = lotService.getForUpdate(id);
        if (lot.getStatus() != LotStatus.HIDDEN || request.revision() == null || request.revision() != lot.getRevision()) throw new ru.urfu.exchangeProject.exception.customEx.news.LotConflictException();
        lot.setRejectReason(null);
        lotService.updateToModeration(lot);
        audit.record(authService.getAuthenticatedUser(), "Возврат лота на модерацию", id, lot.getTitle(), "/lots/" + id, null);
    }

    @PostMapping("/complaints/{id}/process")
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    public void process(@PathVariable("id") Long id, @Valid @RequestBody ComplaintProcessRequest request) throws LotNotFoundException {
        User moderator = authService.getAuthenticatedUser();
        Complaint complaint = complaintService.getForUpdate(id);
        if (complaint.getStatus() != ComplaintStatus.PENDING) throw new ConflictException(ErrorCode.INVALID_COMPLAINT_STATUS);
        String reason = request.moderatorComment();
        if (reason == null || reason.isBlank() || reason.length() > 500) throw new BadRequestException();
        reason = reason.trim();
        List<ComplaintModeratorActionRequest> actions = request.actions() == null ? List.of() : request.actions();
        if (request.action() == ComplaintModeratorDecision.ACCEPT && actions.isEmpty() || request.action() != ComplaintModeratorDecision.ACCEPT && !actions.isEmpty()) throw new BadRequestException();
        User target = switch (complaint.getTargetType()) {
            case USER -> complaint.getTargetUser();
            case LOT -> complaint.getTargetLot().getUser();
            case MESSAGE -> complaint.getTargetMessage().getSender();
        };
        java.util.Set<ComplaintModeratorAction> applied = new java.util.HashSet<>();
        for (ComplaintModeratorActionRequest action : actions) {
            if (action == null || action.type() == null || !applied.add(action.type())) throw new BadRequestException();
            if (action.type() == ComplaintModeratorAction.HIDE_LOT) {
                if (complaint.getTargetType() != ru.urfu.exchangeProject.model.complaint.ComplaintTargetType.LOT) throw new BadRequestException();
                Lot lot = lotService.getForUpdate(complaint.getTargetLot().getId());
                offerService.rejectPendingOffersForLot(lot);
                lotService.hide(lot, reason);
                audit.record(moderator, "Скрытие лота", lot.getId(), lot.getTitle(), "/lots/" + lot.getId(), reason);
            } else if (action.type() == ComplaintModeratorAction.FREEZE_ACCOUNT) {
                userService.freezeUser(target, reason, moderator.getId());
                audit.record(moderator, "Заморозка аккаунта", target.getId(), target.getName(), "/users/" + target.getId(), reason);
            } else if (action.type() == ComplaintModeratorAction.WARN_USER) {
                audit.warn(moderator, target, reason);
            }
        }
        complaintService.process(complaint, moderator, request);
        audit.record(moderator, request.action() == ComplaintModeratorDecision.ACCEPT ? "Жалоба удовлетворена" : "Жалоба отклонена", id,
                "Жалоба №" + id + " — " + target.getName(), null, reason);
    }

    @GetMapping("/decisions")
    public BaseResponse<Page<ru.urfu.exchangeProject.model.moderation.ModerationDecision>> decisions(
            @RequestParam(required = false) String q, @RequestParam(required = false) String action,
            @RequestParam(required = false) java.time.Instant from, @RequestParam(required = false) java.time.Instant to,
            @RequestParam(defaultValue = "1") int page, @RequestParam(name = "per_page", defaultValue = "10") int perPage) {
        return new BaseResponse<>(audit.search(q, action, from, to, page, perPage));
    }

    @Operation(description = "Получение жалоб")
    @GetMapping("/complaints")
    public ComplaintResponse getAll(
            @RequestParam(required = false) ComplaintStatus status,
            @RequestParam(name = "target_type", required = false) ru.urfu.exchangeProject.model.complaint.ComplaintTargetType targetType,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(name = "per_page", defaultValue = "20") int perPage
    ) {
        if(page < 1 || perPage < 1 || perPage > 100){
            throw new BadRequestException();
        }

        Page<Complaint> complaintPage = complaintService.getAll(
                status,
                targetType,
                page,
                perPage
        );

        List<Long> complaintIds = complaintPage.getContent()
                .stream()
                .map(Complaint::getId)
                .toList();

        Map<Long, List<ComplaintAttachment>> attachmentsByComplaintId =
                complaintService.getAttachmentsByComplaintIds(complaintIds)
                        .stream()
                        .collect(Collectors.groupingBy(
                                attachment -> attachment.getComplaint().getId()
                        ));

        List<ComplaintResponse.Item> responses = complaintPage.getContent()
                .stream()
                .map(complaint -> complaintMapper.mapToComplaintResponse(
                        complaint,
                        attachmentsByComplaintId.getOrDefault(
                                complaint.getId(),
                                List.of()
                        )
                ))
                .toList();

        return new ComplaintResponse(
                responses,
                new ComplaintResponse.Meta(
                        page,
                        perPage,
                        complaintPage.getTotalElements(),
                        complaintService.counts(status),
                        complaintService.counts(ComplaintStatus.PENDING)
                )
        );
    }
}
