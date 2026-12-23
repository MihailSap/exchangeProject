package ru.urfu.exchangeProject.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import ru.urfu.exchangeProject.PathsConstants;
import ru.urfu.exchangeProject.dto.BaseResponse;
import ru.urfu.exchangeProject.dto.lot.LotCreateRequest;
import ru.urfu.exchangeProject.dto.lot.LotEstimateRequest;
import ru.urfu.exchangeProject.dto.lot.LotEstimateResponse;
import ru.urfu.exchangeProject.dto.lot.LotListResponse;
import ru.urfu.exchangeProject.dto.lot.LotResponse;
import ru.urfu.exchangeProject.dto.lot.LotUpdateRequest;
import ru.urfu.exchangeProject.dto.lot.want.WantCreateRequest;
import ru.urfu.exchangeProject.dto.review.ReviewStatistics;
import ru.urfu.exchangeProject.exception.customEx.UserNotFoundException;
import ru.urfu.exchangeProject.exception.customEx.news.*;
import ru.urfu.exchangeProject.mapper.LotMapper;
import ru.urfu.exchangeProject.model.chat.Chat;
import ru.urfu.exchangeProject.model.lot.*;
import ru.urfu.exchangeProject.model.lot.want.Want;
import ru.urfu.exchangeProject.model.user.Role;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.model.user.UserStatus;
import ru.urfu.exchangeProject.service.*;
import ru.urfu.exchangeProject.service.estimate.LotEstimateService;
import ru.urfu.exchangeProject.utils.UserValidationUtils;

import java.math.BigDecimal;
import java.util.*;

@Tag(name = "Лоты")
@RestController
@RequestMapping(PathsConstants.ROOT + PathsConstants.LOTS)
public class LotController {

    private final AuthService authService;
    private final LotService lotService;
    private final LotEstimateService estimates;
    private final ru.urfu.exchangeProject.service.impl.LotDiscoveryService discovery;
    private final WantService wantService;
    private final LotPhotoService lotPhotoService;
    private final LotMapper lotMapper;
    private final ReviewService reviewService;
    private final OfferService offerService;
    private final ChatService chatService;

    @Autowired
    public LotController(
            AuthService authService,
            LotService lotService,
            WantService wantService,
            LotPhotoService lotPhotoService,
            LotMapper lotMapper,
            ReviewService reviewService,
            OfferService offerService, ChatService chatService, ru.urfu.exchangeProject.service.impl.LotDiscoveryService discovery,
            LotEstimateService estimates
    ) {
        this.authService = authService;
        this.lotService = lotService;
        this.discovery = discovery;
        this.estimates = estimates;
        this.wantService = wantService;
        this.lotPhotoService = lotPhotoService;
        this.lotMapper = lotMapper;
        this.reviewService = reviewService;
        this.offerService = offerService;
        this.chatService = chatService;
    }

    @Operation(description = "Получение лота по id")
    @SecurityRequirement(name = "bearerAuth")
    @GetMapping("/{id}")
    public BaseResponse<LotResponse> getById(@PathVariable("id") long id)
            throws LotNotFoundException, UserNotFoundException {
        Lot lot = lotService.getById(id);
        validateLotAccess(lot);

        ReviewStatistics ownerReviewStatistics =
                reviewService.getReviewStatistics(lot.getUser().getId());
        LotResponse lotResponse =
                lotMapper.mapToLotResponse(lot, ownerReviewStatistics);
        return new BaseResponse<>(lotResponse);
    }

    @Operation(description = "Получение похожих лотов")
    @GetMapping("/{id}/similar")
    public BaseResponse<List<LotResponse>> getSimilar(@PathVariable("id") Long id) throws LotNotFoundException {
        Lot lot = lotService.getById(id);
        validateLotAccess(lot);

        List<Lot> similar = lotService.getSimilar(lot);

        List<LotResponse> lotResponses = new ArrayList<>();
        for(Lot similarLot : similar){
            ReviewStatistics ownerReviewStatistics = reviewService.getReviewStatistics(similarLot.getUser().getId());
            LotResponse lotResponse = lotMapper.mapToLotResponse(similarLot, ownerReviewStatistics);
            lotResponses.add(lotResponse);
        }

        return new BaseResponse<>(lotResponses);
    }

    @GetMapping("/recommendations")
    public LotListResponse recommendations(@RequestParam(required = false) String q, @RequestParam(name = "category_id", required = false) Long categoryId,
            @RequestParam(required = false) String region, @RequestParam(required = false) LotType type,
            @RequestParam(defaultValue = "false") boolean delivery, @RequestParam(defaultValue = "false") boolean pickup,
            @RequestParam(name = "min_cost", required = false) BigDecimal min, @RequestParam(name = "max_cost", required = false) BigDecimal max,
            @RequestParam(defaultValue = "1") int page, @RequestParam(name = "per_page", defaultValue = "20") int size) {
        User user = authService.getAuthenticatedUser();
        var result = discovery.recommend(user, q, categoryId, region, type, delivery, pickup, min, max, page, size);
        return new LotListResponse(result.items().stream().map(lot -> lotMapper.mapToLotResponse(lot, reviewService.getReviewStatistics(lot.getUser().getId()))).toList(), new LotListResponse.Meta(page, size, result.total(), Map.of()));
    }

    @GetMapping("/{id}/estimate")
    public BaseResponse<LotEstimateResponse> estimateLot(@PathVariable Long id) throws LotNotFoundException {
        Lot lot = lotService.getById(id);
        validateLotAccess(lot);
        if (lot.getCategory() == null) throw new BadRequestException();
        var request = new LotEstimateRequest(lot.getCategory().getId(), lot.getRegion(), lot.getType(),
                lot.getTitle(), lot.getDescription(), id, List.of());
        return new BaseResponse<>(estimates.estimateFromSite(request, lot.getUser().getId()));
    }

    @PostMapping(value = "/estimate", consumes = MediaType.APPLICATION_JSON_VALUE)
    public BaseResponse<LotEstimateResponse> estimate(@Valid @RequestBody LotEstimateRequest request) throws LotNotFoundException {
        return estimate(request, List.of());
    }

    @PostMapping(value = "/estimate", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public BaseResponse<LotEstimateResponse> estimateWithPhotos(@Valid @RequestPart("request") LotEstimateRequest request,
            @RequestPart(value = "photos", required = false) List<MultipartFile> photos) throws LotNotFoundException {
        return estimate(request, photos == null ? List.of() : photos);
    }

    private BaseResponse<LotEstimateResponse> estimate(LotEstimateRequest request, List<MultipartFile> photos) throws LotNotFoundException {
        User user = authService.getAuthenticatedUser();
        validateUser(user);
        List<Long> photoIds = request.photoIds() == null ? List.of() : request.photoIds();
        if (photos.size() + photoIds.size() > 3 || new HashSet<>(photoIds).size() != photoIds.size()) throw new BadRequestException();
        List<String> storedNames = new ArrayList<>();
        if (request.lotId() != null) {
            Lot lot = lotService.getById(request.lotId());
            validateOwner(user, lot.getUser());
            if (request.photoIds() == null) {
                storedNames.addAll(lot.getLotPhotoDataList().stream().limit(3 - photos.size()).map(LotPhoto::getName).toList());
            } else {
                for (Long photoId : photoIds) {
                    LotPhoto photo = lot.getLotPhotoDataList().stream().filter(item -> item.getId().equals(photoId))
                            .findFirst().orElseThrow(LotForbiddenException::new);
                    storedNames.add(photo.getName());
                }
            }
        } else if (!photoIds.isEmpty()) throw new BadRequestException();
        return new BaseResponse<>(estimates.estimate(request, user.getId(), storedNames, photos));
    }

    @Operation(description = "Список или поиск лотов")
    @SecurityRequirement(name = "bearerAuth")
    @GetMapping
    public LotListResponse searchLots(
            @RequestParam(required = false) String q,
            @RequestParam(name = "category_id", required = false)
            @Positive Long categoryId,
            @RequestParam(required = false) String region,
            @RequestParam(required = false) LotType type,
            @RequestParam(defaultValue = "false") boolean delivery,
            @RequestParam(defaultValue = "false") boolean pickup,
            @RequestParam(name = "by_user", required = false)
            @Positive Long byUser,
            @RequestParam(name = "is_mine", required = false) Boolean isMine,
            @RequestParam(required = false) String status,
            @RequestParam(name = "min_cost", required = false)
            BigDecimal minCost,
            @RequestParam(name = "max_cost", required = false)
            BigDecimal maxCost,
            @RequestParam(defaultValue = "date_desc") String sort,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(name = "per_page", defaultValue = "20")
            int perPage
    ) throws CategoryNotFound {
        if (isMine != null && byUser != null) {
            throw new BadRequestException();
        }
        User currentUser = isMine != null ? authService.getAuthenticatedUser() : null;
        List<LotStatus> statuses = parseStatuses(status);
        Page<Lot> lotPage = lotService.searchLots(
                q,
                categoryId,
                region,
                type,
                delivery,
                pickup,
                byUser,
                isMine,
                currentUser,
                statuses,
                minCost,
                maxCost,
                sort,
                page,
                perPage
        );

        Map<LotStatus, Long> statusCounts = Boolean.TRUE.equals(isMine)
                ? lotService.getStatusCounts(currentUser.getId())
                : Map.of();

        List<LotResponse> lotResponses = lotPage
                .map(l -> lotMapper.mapToLotResponse(
                        l,
                        reviewService.getReviewStatistics(l.getUser().getId())
                ))
                .getContent();

        return new LotListResponse(
                lotResponses,
                new LotListResponse.Meta(
                        page,
                        perPage,
                        lotPage.getTotalElements(),
                        statusCounts
                )
        );
    }

    private List<LotStatus> parseStatuses(String status) {
        if (status == null || status.isBlank()) {
            return null;
        }

        try {
            return Arrays.stream(status.split("\\|", -1))
                    .map(String::trim)
                    .map(value -> LotStatus.valueOf(value.toUpperCase(Locale.ROOT)))
                    .distinct()
                    .toList();
        } catch (IllegalArgumentException exception) {
            throw new BadRequestException();
        }
    }

    @PostMapping(value = "/drafts", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    public BaseResponse<LotResponse> createDraft(@Valid @ModelAttribute ru.urfu.exchangeProject.dto.lot.LotDraftRequest request) throws CategoryNotFound {
        User user = authService.getAuthenticatedUser();
        validateUser(user);
        Lot draft = lotService.saveDraft(null, request, user);
        return new BaseResponse<>(lotMapper.mapToLotResponse(draft, reviewService.getReviewStatistics(user.getId())));
    }

    @PatchMapping(value = "/drafts/{id}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    public BaseResponse<LotResponse> saveDraft(@PathVariable long id, @Valid @ModelAttribute ru.urfu.exchangeProject.dto.lot.LotDraftRequest request) throws CategoryNotFound, LotNotFoundException {
        User user = authService.getAuthenticatedUser();
        validateUser(user);
        Lot draft = lotService.getForUpdate(id);
        validateOwner(user, draft.getUser());
        if (request.revision() == null || request.revision() != draft.getRevision()) throw new LotConflictException();
        draft = lotService.saveDraft(draft, request, user);
        return new BaseResponse<>(lotMapper.mapToLotResponse(draft, reviewService.getReviewStatistics(user.getId())));
    }

    @PostMapping("/drafts/{id}/submit")
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    public BaseResponse<LotResponse> submitDraft(@PathVariable long id, @RequestBody ru.urfu.exchangeProject.dto.moderation.ApproveRequest request) throws LotNotFoundException {
        User user = authService.getAuthenticatedUser();
        validateUser(user);
        Lot draft = lotService.getForUpdate(id);
        validateOwner(user, draft.getUser());
        if (request.revision() == null || request.revision() != draft.getRevision()) throw new LotConflictException();
        draft = lotService.submitDraft(draft);
        return new BaseResponse<>(lotMapper.mapToLotResponse(draft, reviewService.getReviewStatistics(user.getId())));
    }

    @Operation(description = "Создание лота")
    @SecurityRequirement(name = "bearerAuth")
    @ResponseStatus(HttpStatus.CREATED)
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public BaseResponse<LotResponse> create(@Valid @ModelAttribute LotCreateRequest lotCreateRequest)
            throws UserNotFoundException, CategoryNotFound {
        User user = authService.getAuthenticatedUser();
        validateUser(user);

        String region;
        String requestRegion = lotCreateRequest.region();
        if(requestRegion != null && !requestRegion.isBlank()){
            region = requestRegion;
        } else {
            region = user.getRegion();
        }

        List<MultipartFile> lotCreateRequestPhotos = lotCreateRequest.photos();
        List<WantCreateRequest> lotCreateRequestWants = lotCreateRequest.wants();
        if(lotCreateRequestPhotos == null || lotCreateRequestWants == null
                || lotCreateRequestPhotos.isEmpty() ||  lotCreateRequestWants.isEmpty()
                || lotCreateRequestPhotos.size() > 10 ){
            throw new BadRequestException();
        }

        Lot lot = lotService.create(lotCreateRequest, region, user);
        ReviewStatistics reviewStatistics = reviewService.getReviewStatistics(user.getId());
        LotResponse lotResponse = lotMapper.mapToLotResponse(lot, reviewStatistics);
        return new BaseResponse<>(lotResponse);
    }

    @Operation(description = "Обновление лота")
    @SecurityRequirement(name = "bearerAuth")
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    @PatchMapping(value = "/{id}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public BaseResponse<LotResponse> update(
            @PathVariable("id") long id, @Valid @ModelAttribute LotUpdateRequest lotUpdateRequest)
            throws UserNotFoundException, CategoryNotFound, LotNotFoundException {
        User user = authService.getAuthenticatedUser();
        validateUser(user);

        Lot lot = lotService.getForUpdate(id);
        validateOwner(user, lot.getUser());

        if(!List.of(LotStatus.ACTIVE, LotStatus.REJECTED, LotStatus.MODERATION).contains(lot.getStatus())){
            throw new LotConflictException();
        }

        List<MultipartFile> lotUpdateRequestPhotos = lotUpdateRequest.photos();
        List<LotPhoto> lotPhotoDataList = lot.getLotPhotoDataList();
        if(lotUpdateRequestPhotos != null && lotPhotoDataList != null
                && (lotPhotoDataList.size() + lotUpdateRequestPhotos.size() > 10)){
            throw new BadRequestException();
        }

        Lot updatedLot = lotService.update(lotUpdateRequest, lot);
        ReviewStatistics reviewStatistics = reviewService.getReviewStatistics(user.getId());
        LotResponse lotResponse = lotMapper.mapToLotResponse(updatedLot, reviewStatistics);
        return new BaseResponse<>(lotResponse);
    }

    @Operation(description = "Мягкое удаление лота")
    @SecurityRequirement(name = "bearerAuth")
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    @DeleteMapping("/{lotId}")
    public void softDelete(@PathVariable("lotId") long lotId) throws LotNotFoundException, UserNotFoundException {
        User user = authService.getAuthenticatedUser();
        validateUser(user);

        Lot lot = lotService.getForUpdate(lotId);
        validateOwner(user, lot.getUser());
        if(lot.getStatus() == LotStatus.DELETED
                || lot.getStatus() == LotStatus.COMPLETED
                || lot.getStatus() == LotStatus.IN_EXCHANGE
                || lot.getStatus() == LotStatus.REJECTED || lot.getStatus() == LotStatus.HIDDEN){
            throw new LotConflictException();
        }
        offerService.rejectOffersByLotAndDeleteLot(lot, lot.getOffers(), lot.getOffersAsTarget());

        List<Chat> chats = lot.getChats();
        if(chats != null && !chats.isEmpty()){
            for(Chat chat : chats){
                if(chat.getArchivedAt() == null){
                    chatService.archive(chat);
                }
            }
        }
    }

    @Operation(description = "Перепубликация архивного лота")
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    @PatchMapping("/{lotId}/republicate")
    public BaseResponse<LotResponse> republicateLot(@PathVariable("lotId") long lotId)
            throws LotNotFoundException, UserNotFoundException {
        User user = authService.getAuthenticatedUser();
        validateUser(user);

        Lot lot = lotService.getForUpdate(lotId);
        User lotOwner = lot.getUser();
        validateOwner(user, lotOwner);

        if(!LotStatus.ARCHIVED.equals(lot.getStatus())){
            throw new LotConflictException();
        }

        Lot republicatedLot = lotService.republicateLot(lot);
        ReviewStatistics ownerReviewStatistics = reviewService.getReviewStatistics(lotOwner.getId());
        LotResponse lotResponse = lotMapper.mapToLotResponse(republicatedLot, ownerReviewStatistics);
        return new BaseResponse<>(lotResponse);
    }

    @Operation(description = "Удаление фото из лота")
    @SecurityRequirement(name = "bearerAuth")
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    @DeleteMapping("/{lotId}/photo/{photoId}")
    public void deletePhoto(@PathVariable("lotId") long lotId, @PathVariable("photoId") long photoId)
            throws LotPhotoNotFoundException, LotNotFoundException, UserNotFoundException {
        User user = authService.getAuthenticatedUser();
        validateUser(user);

        Lot lot = lotService.getForUpdate(lotId);
        validateOwner(user, lot.getUser());

        LotPhoto lotPhoto = lotPhotoService.getById(photoId);
        if(!lot.equals(lotPhoto.getLot()) || lot.getLotPhotoDataList().size() <= 1){
            throw new LotConflictException();
        }
        validateLotStatus(lot);

        lotService.deletePhoto(lot, lotPhoto);
    }

    @Operation(description = "Удаление пожелания из лота")
    @SecurityRequirement(name = "bearerAuth")
    @org.springframework.transaction.annotation.Transactional(rollbackFor = Exception.class)
    @DeleteMapping("/{lotId}/want/{wantId}")
    public void deleteWant(@PathVariable("lotId") long lotId, @PathVariable("wantId") long wantId)
            throws WantNotFoundException, LotNotFoundException, UserNotFoundException {
        User user = authService.getAuthenticatedUser();
        validateUser(user);

        Lot lot = lotService.getForUpdate(lotId);
        validateOwner(user, lot.getUser());

        Want want = wantService.getById(wantId);
        if(!lot.equals(want.getLot()) || lot.getWants().size() <= 1){
            throw new LotConflictException();
        }
        validateLotStatus(lot);

        lotService.deleteWant(lot, want);
    }

    private void validateOwner(User authenticatedUser, User owner) {
        if(!authenticatedUser.equals(owner)) {
            throw new LotForbiddenException();
        }
    }

    private void validateUser(User user) {
        UserValidationUtils.validateUserStatus(user);
        UserValidationUtils.validateEmailConfirmed(user);
    }

    private void validateLotStatus(Lot lot){
        if (lot.getStatus() == LotStatus.IN_EXCHANGE
                || lot.getStatus() == LotStatus.COMPLETED
                || lot.getStatus() == LotStatus.DELETED || lot.getStatus() == LotStatus.HIDDEN
        ){
            throw new LotConflictException();
        }
    }

    private void validateLotAccess(Lot lot){
        LotStatus lotStatus = lot.getStatus();
        User lotOwner = lot.getUser();

        boolean requiresOwnerAccess =
                lotStatus == LotStatus.DRAFT
                        || lotStatus == LotStatus.DELETED
                        || lotStatus == LotStatus.MODERATION
                        || lotStatus == LotStatus.REJECTED || lotStatus == LotStatus.HIDDEN
                        || (lotOwner.getStatus() == UserStatus.FROZEN && lotStatus != LotStatus.IN_EXCHANGE);

        if (requiresOwnerAccess) {
            User user = authService.getAuthenticatedUser();
            if (!Role.ADMIN.equals(user.getRole())) {
                validateOwner(user, lotOwner);
            }
        }

        if (lotStatus == LotStatus.IN_EXCHANGE) {
            User authenticatedUser = authService.getAuthenticatedUser();

            boolean isAdmin = Role.ADMIN.equals(authenticatedUser.getRole());
            boolean isOwner = authenticatedUser.equals(lotOwner);
            boolean isExchangeParticipant = offerService.isExchangeParticipant(
                    lot.getId(),
                    authenticatedUser.getId()
            );

            if (!isAdmin && !isOwner && !isExchangeParticipant) {
                throw new LotForbiddenException();
            }
        }
    }
}
