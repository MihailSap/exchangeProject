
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

    @Autowired
    public LotServiceImpl(
            LotRepository lotRepository,
            CategoryService categoryService,
            LotPhotoService lotPhotoService,
            WantService wantService,
            NotificationService notificationService
    ) {
        this.lotRepository = lotRepository;
        this.categoryService = categoryService;
        this.lotPhotoService = lotPhotoService;
        this.wantService = wantService;
        this.notificationService = notificationService;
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

    @Transactional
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

        return lotRepository.save(lot);
    }

    @Transactional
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

        List<MultipartFile> photos = lotUpdateRequest.photos();

        if (photos != null && !photos.isEmpty()) {
            for (MultipartFile photo : photos) {
                lotPhotoService.create(lot, photo);
            }
        }

        createWantsForLot(lotUpdateRequest.wants(), lot);

        lot.setRejectReason(null);
        lot.setStatus(LotStatus.MODERATION);
        lot.setUpdatedAt(Instant.now());

        for(Offer offer : lot.getOffersAsTarget()){
            notificationService.create(
                    offer.getInitiator(),
                    NotificationType.LOT_UPDATED,
                    NotificationPriority.IMPORTANT,
                    "Лот %s обновлен".formatted(lot.getTitle()),
                    "Лот %s обновлен".formatted(lot.getTitle()),
                    null
            );
        }

        return lotRepository.save(lot);
    }

    @Transactional
    @Override
    public Lot republicateLot(Lot lot) {
        lot.setRejectReason(null);
        lot.setStatus(LotStatus.ACTIVE);
        lot.setPublishedAt(Instant.now());
        lot.setExpiresAt(Instant.now().plus(30, ChronoUnit.DAYS));

        notificationService.create(
                lot.getUser(),
                NotificationType.LOT_REPUBLICATED,
                NotificationPriority.INFO,
                "Лот %s снова активен".formatted(lot.getTitle()),
                "Лот %s снова активен".formatted(lot.getTitle()),
                null
        );

        return lotRepository.save(lot);
    }

    @Transactional
    @Override
    public Lot softDelete(Lot lot) {
        lot.setStatus(LotStatus.DELETED);
        return lotRepository.save(lot);
    }

    @Transactional
    @Override
    public Lot approve(Lot lot){
        lot.setStatus(LotStatus.ACTIVE);
        lot.setRejectReason(null);

        Instant now = Instant.now();
        lot.setPublishedAt(now);
        lot.setExpiresAt(getExpiresAt(now));

        notificationService.create(
                lot.getUser(),
                NotificationType.APPROVE_LOT_MODERATOR,
                NotificationPriority.INFO,
                "Ваш лот %s опубликован".formatted(lot.getTitle()),
                "Ваш лот %s опубликован".formatted(lot.getTitle()),
                null
        );

        return lotRepository.save(lot);
    }

    @Transactional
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
                null
        );
        return lotRepository.save(lot);
    }

    @Transactional
    @Override
    public Lot updateToModeration(Lot lot){
        lot.setStatus(LotStatus.MODERATION);
        lot.setUpdatedAt(Instant.now());
        return lotRepository.save(lot);
    }

    @Transactional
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

    @Transactional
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

    @Transactional
    @Override
    public void deleteWant(Lot lot, Want want) {
        lot.getWants().removeIf(
                item -> Objects.equals(item.getId(), want.getId())
        );

        wantService.delete(want);
        updateAfterAttachmentDeletion(lot);
    }

    private void updateAfterAttachmentDeletion(Lot lot) {
        lot.setRejectReason(null);
        lot.setStatus(LotStatus.MODERATION);
        lot.setUpdatedAt(Instant.now());
        lotRepository.save(lot);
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
