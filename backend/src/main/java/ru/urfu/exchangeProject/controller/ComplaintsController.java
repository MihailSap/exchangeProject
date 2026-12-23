package ru.urfu.exchangeProject.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;
import ru.urfu.exchangeProject.PathsConstants;
import ru.urfu.exchangeProject.dto.BaseResponse;
import ru.urfu.exchangeProject.dto.complaint.ComplaintCreateRequest;
import ru.urfu.exchangeProject.dto.complaint.ComplaintShortResponse;
import ru.urfu.exchangeProject.exception.customEx.UserNotFoundException;
import ru.urfu.exchangeProject.exception.customEx.news.BadRequestException;
import ru.urfu.exchangeProject.exception.customEx.news.LotNotFoundException;
import ru.urfu.exchangeProject.exception.customEx.news.RateLimitExceededException;
import ru.urfu.exchangeProject.model.chat.Message;
import ru.urfu.exchangeProject.model.complaint.Complaint;
import ru.urfu.exchangeProject.model.complaint.ComplaintTargetType;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.service.*;
import ru.urfu.exchangeProject.utils.UserValidationUtils;

@Tag(name = "Жалобы")
@SecurityRequirement(name = "bearerAuth")
@RestController
@RequestMapping(PathsConstants.ROOT + PathsConstants.COMPLAINTS)
public class ComplaintsController {

    private final AuthService authService;
    private final UserService userService;
    private final LotService lotService;
    private final ChatService chatService;
    private final ComplaintService complaintService;
    private final FileService fileService;

    @Autowired
    public ComplaintsController(
            AuthService authService,
            UserService userService,
            LotService lotService,
            ChatService chatService,
            ComplaintService complaintService, FileService fileService
    ) {
        this.authService = authService;
        this.userService = userService;
        this.lotService = lotService;
        this.chatService = chatService;
        this.complaintService = complaintService;
        this.fileService = fileService;
    }

    @Operation(description = "Подача жалобы")
    @PostMapping(consumes = org.springframework.http.MediaType.APPLICATION_JSON_VALUE)
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    public BaseResponse<ComplaintShortResponse> create(@Valid @RequestBody ComplaintCreateRequest request) throws UserNotFoundException, LotNotFoundException {
        return createWithFiles(request, null);
    }

    @PostMapping(consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    public BaseResponse<ComplaintShortResponse> createMultipart(@Valid @RequestPart("complaint") ComplaintCreateRequest request,
            @RequestPart(value = "photos", required = false) java.util.List<org.springframework.web.multipart.MultipartFile> files) throws UserNotFoundException, LotNotFoundException {
        return createWithFiles(request, files);
    }

    @GetMapping("/attachments/{id}")
    public org.springframework.http.ResponseEntity<org.springframework.core.io.Resource> attachment(@PathVariable long id) throws Exception {
        var attachment = complaintService.getAttachment(id, authService.getAuthenticatedUser());
        var resource = fileService.getPrivateResource(attachment.getUrl());
        String type = java.nio.file.Files.probeContentType(resource.getFile().toPath());
        return org.springframework.http.ResponseEntity.ok().contentType(org.springframework.http.MediaType.parseMediaType(type == null ? "application/octet-stream" : type)).body(resource);
    }

    @GetMapping("/{id}/message-photos/{index}")
    public org.springframework.http.ResponseEntity<org.springframework.core.io.Resource> messageEvidence(@PathVariable Long id, @PathVariable int index) throws Exception {
        User user = authService.getAuthenticatedUser();
        Complaint complaint = complaintService.getById(id);
        if (!complaint.getAuthor().getId().equals(user.getId()) && !(user.getRole() == ru.urfu.exchangeProject.model.user.Role.ADMIN && user.getStatus() != ru.urfu.exchangeProject.model.user.UserStatus.FROZEN))
            throw new ru.urfu.exchangeProject.exception.globalEx.ForbiddenException(ru.urfu.exchangeProject.dto.exceptions.ErrorCode.ACCESS_DENIED);
        if (complaint.getTargetMessage() == null || index < 0 || index >= complaint.getTargetMessage().getPhotos().size()) throw new BadRequestException();
        var resource = fileService.getPrivateResource(complaint.getTargetMessage().getPhotos().get(index));
        String type = resource.getFilename().endsWith(".webp") ? "image/webp" : java.nio.file.Files.probeContentType(resource.getFile().toPath());
        return org.springframework.http.ResponseEntity.ok().contentType(org.springframework.http.MediaType.parseMediaType(type == null ? "application/octet-stream" : type)).body(resource);
    }

    private BaseResponse<ComplaintShortResponse> createWithFiles(ComplaintCreateRequest request, java.util.List<org.springframework.web.multipart.MultipartFile> files) throws UserNotFoundException, LotNotFoundException {
        User authenticatedUser = authService.getAuthenticatedUser();
        UserValidationUtils.validateUserStatus(authenticatedUser);
        UserValidationUtils.validateEmailConfirmed(authenticatedUser);

        ComplaintTargetType requestTargetType = request.targetType();
        if((requestTargetType == ComplaintTargetType.USER && (request.targetUserId() == null
                    || request.targetUserId().equals(authenticatedUser.getId())))
                || (requestTargetType == ComplaintTargetType.LOT && request.targetLotId() == null)
                || (requestTargetType == ComplaintTargetType.MESSAGE && request.targetMessageId() == null)){
            throw new BadRequestException();
        }

        Long targetId;
        if(requestTargetType == ComplaintTargetType.USER){
            targetId = request.targetUserId();
        } else if(requestTargetType == ComplaintTargetType.LOT){
            targetId = request.targetLotId();
        } else if (requestTargetType == ComplaintTargetType.MESSAGE){
            targetId = request.targetMessageId();
        } else {
            throw new BadRequestException();
        }
        boolean isDuplicatesExists = complaintService.exists(
                authenticatedUser,
                request.reason(),
                request.customReason(),
                requestTargetType,
                targetId
        );
        if(isDuplicatesExists){
            throw new BadRequestException();
        }
        long complaintsCountFor24Hours = complaintService.countLast24Hours(authenticatedUser);
        if(complaintsCountFor24Hours >= 10){
            throw new RateLimitExceededException("Можно подать не более 10 жалоб за сутки");
        }

        Complaint complaint;
        if(requestTargetType == ComplaintTargetType.USER){
            User targetUser = userService.getById(request.targetUserId());
            complaint = complaintService.create(request, authenticatedUser, null, targetUser, null);
        } else if (requestTargetType == ComplaintTargetType.LOT){
            Lot targetLot = lotService.getById(request.targetLotId());
            complaint = complaintService.create(request, authenticatedUser, targetLot, null, null);
        } else {
            Message message = chatService.getMessageById(request.targetMessageId());
            complaint = complaintService.create(request, authenticatedUser, null, null, message);
        }

        complaintService.attach(complaint, files);
        ComplaintShortResponse complaintShortResponse = new ComplaintShortResponse(complaint.getId(), complaint.getStatus());
        return new BaseResponse<>(complaintShortResponse);
    }
}
