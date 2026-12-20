package ru.urfu.exchangeProject.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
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
    private final LotMapper lotMapper;
    private final ReviewService reviewService;
    private final ComplaintService complaintService;
    private final UserService userService;
    private final AuthService authService;
    private final ComplaintMapper complaintMapper;

    @Autowired
    public ModerationController(
            LotService lotService,
            LotMapper lotMapper,
            ReviewService reviewService,
            ComplaintService complaintService,
            UserService userService,
            AuthService authService,
            ComplaintMapper complaintMapper
    ) {
        this.lotService = lotService;
        this.lotMapper = lotMapper;
        this.reviewService = reviewService;
        this.complaintService = complaintService;
        this.userService = userService;
        this.authService = authService;
        this.complaintMapper = complaintMapper;
    }

    @Operation(description = "Получение списка лотов на модерации")
    @GetMapping("/lots")
    public LotListResponse getModerationLots(
            @RequestParam(defaultValue = "1")
            @Min(1) int page,
            @RequestParam(name = "per_page", defaultValue = "20")
            @Min(1) int perPage
    ) {
        Page<Lot> lotPage = lotService.getModerationLots(page, perPage);

        List<LotResponse> lotResponses = lotPage
                .map(lot -> lotMapper.mapToLotResponse(lot, reviewService.getReviewStatistics(lot.getUser().getId())))
                .getContent();

        return new LotListResponse(
                lotResponses, new LotListResponse.Meta(page, perPage, lotPage.getTotalElements()));
    }

    @Operation(description = "Одобрение лота")
    @PostMapping("/lots/{lotId}/approve")
    public void approve(@PathVariable("lotId") Long lotId) throws LotNotFoundException {
        Lot lot = lotService.getById(lotId);
        if(lot.getStatus() != LotStatus.MODERATION){
            throw new BadRequestException();
        }
        lotService.approve(lot);
    }

    @Operation(description = "Отклонение лота")
    @PostMapping("/lots/{lotId}/reject")
    public BaseResponse<RejectResponse> reject(@PathVariable("lotId") Long lotId, @RequestBody @Valid RejectRequest request) throws LotNotFoundException {
        Lot lot = lotService.getById(lotId);
        if(lot.getStatus() != LotStatus.MODERATION){
            throw new BadRequestException();
        }
        String rejectReason = request.reason().trim();
        lotService.reject(lot, rejectReason);
        return new BaseResponse<>(new RejectResponse(rejectReason));
    }

    @Operation(description = "Обработка жалобы")
    @PostMapping("/complaints/{id}/process")
    public void process(@PathVariable("id") Long id, @Valid @RequestBody ComplaintProcessRequest request){
        User authenticatedAdmin = authService.getAuthenticatedUser();
        Complaint complaint = complaintService.getById(id);
        if(complaint.getStatus() != ComplaintStatus.PENDING){
            throw new ConflictException(ErrorCode.INVALID_COMPLAINT_STATUS);
        }
        List<ComplaintModeratorActionRequest> actions = request.actions();
        if(actions != null && !actions.isEmpty() && request.action() == ComplaintModeratorDecision.ACCEPT){
            for(ComplaintModeratorActionRequest action : actions){
                if(action.type() == ComplaintModeratorAction.FREEZE_ACCOUNT){
                    User targetUser = complaint.getTargetUser();
                    userService.freezeUser(targetUser, request.moderatorComment());
                } else if (action.type() == ComplaintModeratorAction.HIDE_LOT) {
                    Lot targetLot = complaint.getTargetLot();
                    lotService.softDelete(targetLot);
                } else if (action.type() == ComplaintModeratorAction.WARN_USER) {
                    //TODO
                }
            }
        }
        complaintService.process(complaint, authenticatedAdmin, request);
    }


    @Operation(description = "Получение жалоб")
    @GetMapping("/complaints")
    public ComplaintResponse getAll(
            @RequestParam(required = false) ComplaintStatus status,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(name = "per_page", defaultValue = "20") int perPage
    ) {
        if(page < 1 || perPage < 1 || perPage > 10_000){
            throw new BadRequestException();
        }

        Page<Complaint> complaintPage = complaintService.getAll(
                status,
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
                        complaintPage.getTotalElements()
                )
        );
    }
}
