
package ru.urfu.exchangeProject.service.impl;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import ru.urfu.exchangeProject.dto.lot.LotCreateRequest;
import ru.urfu.exchangeProject.dto.lot.LotDraftRequest;
import org.springframework.scheduling.annotation.Scheduled;
import ru.urfu.exchangeProject.dto.lot.LotUpdateRequest;
import ru.urfu.exchangeProject.dto.lot.want.WantCreateRequest;
import ru.urfu.exchangeProject.exception.customEx.news.*;
import ru.urfu.exchangeProject.model.category.Category;
import ru.urfu.exchangeProject.model.lot.*;
import ru.urfu.exchangeProject.model.lot.want.Want;
import ru.urfu.exchangeProject.model.notification.NotificationPriority;
import ru.urfu.exchangeProject.model.notification.NotificationType;
import ru.urfu.exchangeProject.model.offer.Offer;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.model.user.UserStatus;
import ru.urfu.exchangeProject.repository.LotRepository;
import ru.urfu.exchangeProject.service.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class LotServiceImpl implements LotService {

    private final LotRepository lotRepository;
    private final CategoryService categoryService;
    private final LotPhotoService lotPhotoService;
    private final WantService wantService;
    private final NotificationService notificationService;
    private final ChatService chatService;
    private final ru.urfu.exchangeProject.repository.UserRepository users;

    @Autowired
    public LotServiceImpl(
            LotRepository lotRepository,
            CategoryService categoryService,
            LotPhotoService lotPhotoService,
            WantService wantService,
            NotificationService notificationService, ChatService chatService, ru.urfu.exchangeProject.repository.UserRepository users
    ) {
        this.lotRepository = lotRepository;
        this.categoryService = categoryService;
        this.lotPhotoService = lotPhotoService;
        this.wantService = wantService;
        this.notificationService = notificationService;
        this.chatService = chatService;
        this.users = users;
    }

    @Transactional(readOnly = true)
    @Override
    public List<Lot> getSimilar(Lot lot) {
        long id = lot.getId();
        Long categoryId = lot.getCategory().getId();
        LotType type = lot.getType();

        List<Lot> similarLots = new ArrayList<>(5);

        similarLots.addAll(
                lotRepository.findSimilarByCategoryAndType(
                        id,
                        categoryId,
                        type,
                        LotStatus.ACTIVE,
                        UserStatus.FROZEN,
                        PageRequest.of(0, 5)
                )
        );

        int remaining = 5 - similarLots.size();

        if (remaining > 0) {
            similarLots.addAll(
                    lotRepository.findSimilarByCategory(
                            id,
                            categoryId,
                            type,
                            LotStatus.ACTIVE,
                            UserStatus.FROZEN,
                            PageRequest.of(0, remaining)
                    )
            );
        }

        remaining = 5 - similarLots.size();

        if (remaining > 0) {
            similarLots.addAll(
                    lotRepository.findSimilarByType(
                            id,
                            categoryId,
                            type,
                            LotStatus.ACTIVE,
                            UserStatus.FROZEN,
                            PageRequest.of(0, remaining)
                    )
            );
        }

        return similarLots;
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Lot getForUpdate(long id) throws LotNotFoundException {
        return lotRepository.findForUpdate(id).orElseThrow(() -> new LotNotFoundException("Лот не найден"));
    }

    @Transactional(readOnly = true)
    @Override
    public Lot getById(long id) throws LotNotFoundException {
        return lotRepository.findById(id)
                .orElseThrow(() -> new LotNotFoundException("Лот не найден"));
    }

    @Transactional(readOnly = true)
    @Override
    public Page<Lot> searchLots(
            String q,
            Long categoryId,
            String region,
            LotType type,
            boolean delivery,
            boolean pickup,
            Long byUser,
            Boolean isMine,
            User currentUser,
            List<LotStatus> statuses,
            BigDecimal minCost,
            BigDecimal maxCost,
            String sort,
            int page,
            int perPage
    ) throws CategoryNotFound {
        if (minCost != null && maxCost != null && minCost.compareTo(maxCost) > 0
                || (minCost != null && minCost.compareTo(BigDecimal.ZERO) < 0)
                || (maxCost != null && maxCost.compareTo(BigDecimal.ZERO) < 0)
                || (q != null && q.length() > 200)
                || page < 1
                || perPage < 1 || perPage > 100
        ) {
            throw new BadRequestException();
        }

        LotSort lotSort;

        try {
            lotSort = LotSort.fromValue(sort);
        } catch (IllegalArgumentException exception) {
            throw new BadRequestException();
        }

        q = q != null ? q.trim() : "";
        region = region != null ? region.trim() : "";

        Pageable pageable = PageRequest.of(
                page - 1,
                perPage,
                lotSort.toSort()
        );

        List<Long> categoryIds = categoryId == null
                ? List.of(-1L)
                : getCategoryIdsWithDescendants(categoryId);

        boolean filterByDeliveryMethod = delivery || pickup;

        List<DeliveryMethod> deliveryMethods;

        if (delivery && pickup) {
            deliveryMethods = List.of(
                    DeliveryMethod.DELIVERY,
                    DeliveryMethod.PICKUP,
                    DeliveryMethod.BOTH
            );
        } else if (delivery) {
            deliveryMethods = List.of(
                    DeliveryMethod.DELIVERY,
                    DeliveryMethod.BOTH
            );
        } else if (pickup) {
            deliveryMethods = List.of(
                    DeliveryMethod.PICKUP,
                    DeliveryMethod.BOTH
            );
        } else {
            deliveryMethods = List.of(
                    DeliveryMethod.DELIVERY,
                    DeliveryMethod.PICKUP,
                    DeliveryMethod.BOTH
            );
        }

        if (!Boolean.TRUE.equals(isMine)) {
            statuses = statuses == null || statuses.isEmpty() || statuses.contains(LotStatus.ACTIVE)
                    ? List.of(LotStatus.ACTIVE) : List.of();
            if (statuses.isEmpty()) return Page.empty(pageable);
        }
        boolean filterByStatus = statuses != null && !statuses.isEmpty();

        List<LotStatus> statusesForQuery = filterByStatus
                ? statuses
                : List.of(LotStatus.values());

        boolean filterByCurrentUser = isMine != null;
        boolean excludeCurrentUser = Boolean.FALSE.equals(isMine);
        Long currentUserId = currentUser != null ? currentUser.getId() : null;
        boolean allowFrozenCurrentUser = Boolean.TRUE.equals(isMine) && currentUserId != null;

        return lotRepository.searchLots(
                UserStatus.FROZEN,
                q,
                categoryId,
                categoryIds,
                region,
                type,
                filterByDeliveryMethod,
                deliveryMethods,
                byUser,
                filterByCurrentUser,
                excludeCurrentUser,
                currentUserId,
                allowFrozenCurrentUser,
                filterByStatus,
                statusesForQuery,
                minCost,
                maxCost,
                pageable
        );
    }

    private List<Long> getCategoryIdsWithDescendants(Long categoryId)
            throws CategoryNotFound {

        Category category = categoryService.findById(categoryId);

        if (!categoryService.isEffectivelyActive(category)) {
            return List.of(-1L);
        }
        Set<Long> categoryIds = new LinkedHashSet<>();
        collectCategoryIds(category, categoryIds);

        return new ArrayList<>(categoryIds);
    }

    private void collectCategoryIds(
            Category category,
            Set<Long> categoryIds
    ) {
        if (category == null
                || !Boolean.TRUE.equals(category.getActive())
                || !categoryIds.add(category.getId())) {
            return;
        }

        if (category.getChildren() == null) {
            return;
        }

        for (Category child : category.getChildren()) {
            collectCategoryIds(child, categoryIds);
        }
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Lot saveDraft(Lot draft, LotDraftRequest request, User user) throws CategoryNotFound {
        if (draft == null && request.draftKey() != null) {
            if (!request.draftKey().matches("[a-zA-Z0-9-]{1,100}")) throw new BadRequestException();
            users.findForUpdate(user.getId());
            draft = lotRepository.findByUser_IdAndDraftKey(user.getId(), request.draftKey()).orElse(null);
            if (draft != null) {
                if (draft.getStatus() != LotStatus.DRAFT) throw new LotConflictException();
                return draft;
            }
        }
        if (draft == null) {
            draft = new Lot();
            draft.setDraftKey(request.draftKey());
            draft.setUser(user);
            draft.setCreatedAt(Instant.now());
            draft.setStatus(LotStatus.DRAFT);
        } else if (draft.getStatus() != LotStatus.DRAFT || !draft.getUser().getId().equals(user.getId())) {
            throw new LotConflictException();
        }
        draft.setTitle(request.title() == null ? "" : request.title());
        draft.setDescription(request.description() == null ? "" : request.description());
        draft.setRegion(request.region() == null ? "" : request.region());
        draft.setType(request.type() == null ? LotType.PRODUCT : request.type());
        draft.setDeliveryMethod(request.deliveryMethod() == null ? DeliveryMethod.BOTH : request.deliveryMethod());
        draft.setEstimatedCost(request.estimatedCost());
        if (request.categoryId() != null) {
            Category category = categoryService.findById(request.categoryId());
            validateCategoryIsActive(category);
            draft.setCategory(category);
        } else draft.setCategory(null);
        draft.setUpdatedAt(Instant.now());
        lotRepository.save(draft);
        List<Long> keep = request.photoIds() == null ? List.of() : request.photoIds();
        List<MultipartFile> photos = request.photos() == null ? List.of() : request.photos();
        if (keep.size() + photos.size() > 10 || new HashSet<>(keep).size() != keep.size()
                || !draft.getLotPhotoDataList().stream().map(LotPhoto::getId).toList().containsAll(keep)) throw new BadRequestException();
        for (LotPhoto photo : new ArrayList<>(draft.getLotPhotoDataList())) {
            if (!keep.contains(photo.getId())) {
                draft.getLotPhotoDataList().remove(photo);
                lotPhotoService.delete(photo);
            }
        }
        List<LotPhoto> uploaded = new ArrayList<>();
        for (MultipartFile photo : photos) uploaded.add(lotPhotoService.create(draft, photo));
        List<Long> order = request.photoOrder();
        if (order != null) {
            if (order.size() != keep.size() + uploaded.size() || order.stream().filter(id -> id == 0).count() != uploaded.size()
                    || !new HashSet<>(order.stream().filter(id -> id != 0).toList()).equals(new HashSet<>(keep))) throw new BadRequestException();
            Iterator<LotPhoto> newcomers = uploaded.iterator();
            for (int position = 0; position < order.size(); position++) {
                Long id = order.get(position);
                LotPhoto photo = id == 0 ? newcomers.next() : draft.getLotPhotoDataList().stream().filter(item -> item.getId().equals(id)).findFirst().orElseThrow(BadRequestException::new);
                photo.setPosition(position);
            }
        }
        for (Want want : new ArrayList<>(draft.getWants())) {
            draft.getWants().remove(want);
            wantService.delete(want);
        }
        createWantsForLot(request.wants(), draft);
        return lotRepository.saveAndFlush(draft);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Lot submitDraft(Lot draft) {
        if (draft.getStatus() != LotStatus.DRAFT) throw new LotConflictException();
        if (draft.getTitle().trim().length() < 3 || draft.getTitle().length() > 120 || draft.getDescription().trim().length() < 10
                || draft.getDescription().length() > 1000 || draft.getCategory() == null || draft.getRegion().isBlank()
                || draft.getEstimatedCost() == null || draft.getEstimatedCost().signum() <= 0
                || draft.getLotPhotoDataList().isEmpty() || draft.getWants().isEmpty()) throw new BadRequestException();
        validateCategoryIsActive(draft.getCategory());
        for (Want want : draft.getWants()) {
            if (want.getCategory() != null) validateCategoryIsActive(want.getCategory());
        }
        draft.setStatus(LotStatus.MODERATION);
        draft.setUpdatedAt(Instant.now());
        return lotRepository.saveAndFlush(draft);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Lot hide(Lot lot, String reason) {
        if (lot.getStatus() == LotStatus.DELETED || lot.getStatus() == LotStatus.COMPLETED || lot.getStatus() == LotStatus.IN_EXCHANGE) throw new LotConflictException();
        lot.setStatus(LotStatus.HIDDEN);
        lot.setRejectReason(reason);
        notificationService.create(lot.getUser(), NotificationType.REJECT_LOT_MODERATOR, NotificationPriority.CRITICAL, "Лот скрыт модератором", reason, "/lots/" + lot.getId());
        return lotRepository.save(lot);
    }

    @Transactional(rollbackFor = Exception.class)
    @Scheduled(fixedDelay = 60000)
    public void archiveDueLots() {
        Instant now = Instant.now();
        for (Lot lot : lotRepository.findDueForArchive(LotStatus.ACTIVE, now.plus(3, ChronoUnit.DAYS), now)) {
            if (!lot.getExpiresAt().isAfter(now)) {
                lot.setStatus(LotStatus.ARCHIVED);
                lot.setArchivedAt(now);
            } else if (lot.getArchiveReminderAt() == null) {
                lot.setArchiveReminderAt(now);
                notificationService.create(lot.getUser(), NotificationType.LOT_ARCHIVED, NotificationPriority.INFO,
                        "Лот будет архивирован через 3 дня", "Лот " + lot.getTitle() + " будет архивирован через 3 дня.", "/lots/" + lot.getId());
            }
        }
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Lot create(
            LotCreateRequest lotCreateRequest,
            String region,
            User user
    ) throws CategoryNotFound {

        Lot lot = new Lot();
        lot.setTitle(lotCreateRequest.title());
        lot.setDescription(lotCreateRequest.description());
        lot.setRegion(region);
        lot.setType(lotCreateRequest.type());
        lot.setDeliveryMethod(lotCreateRequest.deliveryMethod());
        lot.setEstimatedCost(lotCreateRequest.estimatedCost());
        lot.setUser(user);
        lot.setStatus(LotStatus.MODERATION);
        lot.setCreatedAt(Instant.now());
        lot.setUpdatedAt(Instant.now());

        Category category = categoryService.findById(
                lotCreateRequest.categoryId()
        );
        validateCategoryIsActive(category);
        lot.setCategory(category);

        lotRepository.save(lot);

        List<MultipartFile> photos = lotCreateRequest.photos();

        if (photos != null && !photos.isEmpty()) {
            for (MultipartFile photo : photos) {
                lotPhotoService.create(lot, photo);
            }
        }

        createWantsForLot(lotCreateRequest.wants(), lot);

        return lotRepository.saveAndFlush(lot);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Lot update(
            LotUpdateRequest lotUpdateRequest,
            Lot lot
    ) throws CategoryNotFound {

        String title = lotUpdateRequest.title();
        if (title != null && !title.isBlank()) {
            lot.setTitle(title);
        }

        String description = lotUpdateRequest.description();
        if (description != null && !description.isBlank()) {
            lot.setDescription(description);
        }

        Long categoryId = lotUpdateRequest.categoryId();
        if (categoryId != null) {
            Category category = categoryService.findById(categoryId);
            validateCategoryIsActive(category);
            lot.setCategory(category);
        }

        String region = lotUpdateRequest.region();
        if (region != null && !region.isBlank()) {
            lot.setRegion(region);
        }

        LotType lotType = lotUpdateRequest.type();
        if (lotType != null) {
            lot.setType(lotType);
        }

        DeliveryMethod deliveryMethod = lotUpdateRequest.deliveryMethod();
        if (deliveryMethod != null) {
            lot.setDeliveryMethod(deliveryMethod);
        }

        BigDecimal estimatedCost = lotUpdateRequest.estimatedCost();
        if (estimatedCost != null) {
            lot.setEstimatedCost(estimatedCost);
        }

        List<MultipartFile> photos = lotUpdateRequest.photos() == null ? List.of() : lotUpdateRequest.photos();
        List<Long> removed = lotUpdateRequest.removedPhotoIds() == null ? List.of() : lotUpdateRequest.removedPhotoIds();
        Set<Long> removedIds = new HashSet<>(removed);
        List<LotPhoto> existing = lot.getLotPhotoDataList();
        int finalCount = existing.size() - removedIds.size() + photos.size();
        if (removedIds.size() != removed.size() || finalCount < 1 || finalCount > 10
                || !existing.stream().map(LotPhoto::getId).toList().containsAll(removedIds)) {
            throw new BadRequestException();
        }
        if (!removedIds.isEmpty() || !photos.isEmpty()) {
            List<LotPhoto> retained = existing.stream().sorted(Comparator
                    .comparing(LotPhoto::getPosition, Comparator.nullsLast(Comparator.naturalOrder()))
                    .thenComparing(LotPhoto::getId)).toList();
            int position = 0;
            for (LotPhoto photo : retained) {
                if (removedIds.contains(photo.getId())) {
                    existing.remove(photo);
                    lotPhotoService.delete(photo);
                } else {
                    photo.setPosition(position++);
                }
            }
            for (MultipartFile photo : photos) {
                lotPhotoService.create(lot, photo).setPosition(position++);
            }
        }

        createWantsForLot(lotUpdateRequest.wants(), lot);

        lot.setRejectReason(null);
        lot.setStatus(LotStatus.MODERATION);
        lot.setUpdatedAt(Instant.now());

        notifyLotUpdated(lot);

        return lotRepository.saveAndFlush(lot);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Lot republicateLot(Lot lot) {
        lot.setRejectReason(null);
        lot.setStatus(LotStatus.ACTIVE);
        lot.setPublishedAt(Instant.now());
        lot.setExpiresAt(Instant.now().plus(30, ChronoUnit.DAYS));
        lot.setArchivedAt(null);
        lot.setArchiveReminderAt(null);

        notificationService.create(
                lot.getUser(),
                NotificationType.LOT_REPUBLICATED,
                NotificationPriority.INFO,
                "Лот %s снова активен".formatted(lot.getTitle()),
                "Лот %s снова активен".formatted(lot.getTitle()),
                "/lots/" + lot.getId()
        );

        return lotRepository.saveAndFlush(lot);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Lot softDelete(Lot lot) {
        if (lot.getStatus() == LotStatus.DRAFT) {
            for (LotPhoto photo : new ArrayList<>(lot.getLotPhotoDataList())) {
                lot.getLotPhotoDataList().remove(photo);
                lotPhotoService.delete(photo);
            }
            for (Want want : new ArrayList<>(lot.getWants())) {
                lot.getWants().remove(want);
                wantService.delete(want);
            }
        }
        lot.setStatus(LotStatus.DELETED);
        return lotRepository.save(lot);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Lot approve(Lot lot){
        lot.setStatus(LotStatus.ACTIVE);
        lot.setRejectReason(null);

        Instant now = Instant.now();
        lot.setPublishedAt(now);
        lot.setExpiresAt(getExpiresAt(now));
        lot.setArchivedAt(null);
        lot.setArchiveReminderAt(null);

        notificationService.create(
                lot.getUser(),
                NotificationType.APPROVE_LOT_MODERATOR,
                NotificationPriority.INFO,
                "Ваш лот %s опубликован".formatted(lot.getTitle()),
                "Ваш лот %s опубликован".formatted(lot.getTitle()),
                "/lots/" + lot.getId()
        );

        return lotRepository.saveAndFlush(lot);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Lot reject(Lot lot, String rejectReason){
        lot.setStatus(LotStatus.REJECTED);
        lot.setRejectReason(rejectReason);
        notificationService.create(
                lot.getUser(),
                NotificationType.REJECT_LOT_MODERATOR,
                NotificationPriority.CRITICAL,
                "Ваше объявление было отклонено модератором",
                "Ваше объявление было отклонено модератором. Причина: "
                        + rejectReason
                        + ". Вы можете изменить объявление согласно правилам площадки и отправить снова.",
                "/lots/" + lot.getId()
        );
        return lotRepository.save(lot);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Lot updateToModeration(Lot lot){
        lot.setStatus(LotStatus.MODERATION);
        lot.setUpdatedAt(Instant.now());
        return lotRepository.save(lot);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Lot updateToCompleted(Lot lot) {
        lot.setStatus(LotStatus.COMPLETED);
        return lotRepository.save(lot);
    }

    @Transactional(readOnly = true)
    @Override
    public Page<Lot> getModerationLots(int page, int perPage) {
        Pageable pageable = PageRequest.of(
                page - 1,
                perPage,
                Sort.by(
                        Sort.Order.asc("createdAt"),
                        Sort.Order.asc("id")
                )
        );

        return lotRepository.findAllByStatus(
                LotStatus.MODERATION,
                pageable
        );
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public void deletePhoto(Lot lot, LotPhoto lotPhoto) {
        lot.getLotPhotoDataList().removeIf(
                photo -> Objects.equals(photo.getId(), lotPhoto.getId())
        );

        lotPhotoService.delete(lotPhoto);
        updateAfterAttachmentDeletion(lot);
    }

    @Transactional(readOnly = true)
    @Override
    public Map<LotStatus, Long> getStatusCounts(long userId) {
        Map<LotStatus, Long> counts = new EnumMap<>(LotStatus.class);

        for (LotStatus status : LotStatus.values()) {
            counts.put(status, 0L);
        }

        lotRepository.countByStatusForUser(userId).forEach(item ->
                counts.put(item.getStatus(), item.getLotCount())
        );

        return counts;
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public void deleteWant(Lot lot, Want want) {
        lot.getWants().removeIf(
                item -> Objects.equals(item.getId(), want.getId())
        );

        wantService.delete(want);
        updateAfterAttachmentDeletion(lot);
    }

    private void updateAfterAttachmentDeletion(Lot lot) {
        if (lot.getStatus() == LotStatus.DRAFT) {
            lot.setUpdatedAt(Instant.now());
            lotRepository.save(lot);
            return;
        }
        lot.setRejectReason(null);
        lot.setStatus(LotStatus.MODERATION);
        lot.setUpdatedAt(Instant.now());
        lotRepository.save(lot);
        notifyLotUpdated(lot);
    }

    private void notifyLotUpdated(Lot lot) {
        Set<Offer> affected = new LinkedHashSet<>(lot.getOffersAsTarget());
        lot.getOffers().forEach(item -> affected.add(item.getOffer()));
        Set<Long> notified = new HashSet<>();
        Set<Long> chats = new HashSet<>();
        for (Offer offer : affected) {
            if (offer.getStatus() != ru.urfu.exchangeProject.model.offer.OfferStatus.SENT && offer.getStatus() != ru.urfu.exchangeProject.model.offer.OfferStatus.VIEWED) continue;
            User other = offer.getInitiator().getId().equals(lot.getUser().getId()) ? offer.getRecipient() : offer.getInitiator();
            if (offer.getChat() != null && chats.add(offer.getChat().getId())) chatService.createLotUpdatedMessage(offer.getChat(), lot);
            if (notified.add(other.getId())) notificationService.create(other, NotificationType.LOT_UPDATED, NotificationPriority.IMPORTANT,
                    "Лот изменён", "Лот «" + lot.getTitle() + "» изменён", offer.getChat() == null ? "/offers/" + offer.getId() : "/chats?chat=" + offer.getChat().getId());
        }
    }

    private Instant getExpiresAt(Instant now){
        return now.plus(30, ChronoUnit.DAYS);
    }

    private void createWantsForLot(
            List<WantCreateRequest> wantCreateRequests,
            Lot lot
    ) throws CategoryNotFound {

        if (wantCreateRequests != null && !wantCreateRequests.isEmpty()) {
            for (WantCreateRequest wantCreateRequest : wantCreateRequests) {
                wantService.create(wantCreateRequest, lot);
            }
        }
    }

    private void validateCategoryIsActive(Category category) {
        if (!categoryService.isEffectivelyActive(category)) {
            throw new BadRequestException();
        }
    }
}
