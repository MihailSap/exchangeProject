package ru.urfu.exchangeProject.service.impl;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.urfu.exchangeProject.dto.exceptions.ErrorCode;
import ru.urfu.exchangeProject.exception.customEx.NotFoundException;
import ru.urfu.exchangeProject.exception.customEx.news.LotNotFoundException;
import ru.urfu.exchangeProject.model.chat.Chat;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.lot.LotStatus;
import ru.urfu.exchangeProject.model.notification.NotificationPriority;
import ru.urfu.exchangeProject.model.notification.NotificationType;
import ru.urfu.exchangeProject.model.offer.Offer;
import ru.urfu.exchangeProject.model.offer.OfferItem;
import ru.urfu.exchangeProject.model.offer.OfferStatus;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.repository.ChatRepository;
import ru.urfu.exchangeProject.repository.OfferRepository;
import ru.urfu.exchangeProject.service.LotService;
import ru.urfu.exchangeProject.service.ChatService;
import ru.urfu.exchangeProject.exception.customEx.news.BadRequestException;
import ru.urfu.exchangeProject.exception.customEx.news.LotConflictException;
import ru.urfu.exchangeProject.exception.customEx.news.LotForbiddenException;
import ru.urfu.exchangeProject.service.NotificationService;
import ru.urfu.exchangeProject.service.OfferService;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import jakarta.persistence.criteria.Predicate;
import ru.urfu.exchangeProject.model.offer.OfferDirection;

import java.time.Instant;
import java.util.*;

@Service
public class OfferServiceImpl implements OfferService {

    private final OfferRepository offerRepository;
    private final LotService lotService;
    private final NotificationService notificationService;
    private final ChatRepository chatRepository;
    private final ChatService chatService;
    private final ru.urfu.exchangeProject.mapper.OfferMapper offerMapper;

    @Autowired
    public OfferServiceImpl(
            OfferRepository offerRepository,
            LotService lotService,
            NotificationService notificationService,
            ChatRepository chatRepository,
            ChatService chatService, ru.urfu.exchangeProject.mapper.OfferMapper offerMapper
    ) {
        this.offerRepository = offerRepository;
        this.lotService = lotService;
        this.notificationService = notificationService;
        this.chatRepository = chatRepository;
        this.chatService = chatService;
        this.offerMapper = offerMapper;
    }

    @Transactional(readOnly = true)
    @Override
    public boolean isExchangeParticipant(long lotId, long userId) {
        long count = offerRepository.countExchangeOffersByLotAndParticipant(
                lotId,
                userId,
                List.of(OfferStatus.ACCEPTED, OfferStatus.HALF_COMPLETED)
        );

        return count > 0;
    }

    @Transactional(readOnly = true)
    @Override
    public Page<Offer> getUserOffers(
            long userId,
            Set<OfferDirection> directions,
            Set<OfferStatus> statuses,
            Pageable pageable
    ) {
        Specification<Offer> specification = (root, query, criteriaBuilder) -> {
            List<Predicate> predicates = new ArrayList<>();
            List<Predicate> directionPredicates = new ArrayList<>();
            boolean allDirections = directions == null || directions.isEmpty();
            if (allDirections || directions.contains(OfferDirection.INCOMING)) {
                directionPredicates.add(criteriaBuilder.equal(root.get("recipient").get("id"), userId));
            }

            if (allDirections || directions.contains(OfferDirection.OUTGOING)) {
                directionPredicates.add(criteriaBuilder.equal(root.get("initiator").get("id"), userId));
            }

            predicates.add(criteriaBuilder.or(
                    directionPredicates.toArray(new Predicate[0])));

            if (statuses != null && !statuses.isEmpty()) {
                predicates.add(root.get("status").in(statuses));
            }

            if (statuses != null && statuses.containsAll(Set.of(
                    OfferStatus.COMPLETED, OfferStatus.CANCELLED, OfferStatus.REJECTED
            )) && query.getResultType() != Long.class) {
                query.orderBy(
                        criteriaBuilder.desc(criteriaBuilder.coalesce(
                                root.<Instant>get("closedAt"), root.<Instant>get("createdAt")
                        )),
                        criteriaBuilder.desc(root.get("id"))
                );
            }

            return criteriaBuilder.and(predicates.toArray(new Predicate[0]));
        };

        return offerRepository.findAll(specification, pageable);
    }

    @Transactional(readOnly = true)
    @Override
    public Map<String, Long> getCounts(long userId) {
        Map<String, Long> counts = new LinkedHashMap<>();
        for (String key : List.of("incoming", "outgoing", "accepted", "archive", "completed")) counts.put(key, 0L);
        for (OfferRepository.OfferCount row : offerRepository.countByDirectionAndStatus(userId)) {
            String key = switch (row.getStatus()) {
                case SENT, VIEWED -> row.getRecipientId() == userId ? "incoming" : "outgoing";
                case ACCEPTED, HALF_COMPLETED -> "accepted";
                case COMPLETED, REJECTED, CANCELLED -> "archive";
            };
            counts.merge(key, row.getCount(), Long::sum);
            if (row.getStatus() == OfferStatus.COMPLETED) counts.merge("completed", row.getCount(), Long::sum);
        }
        return counts;
    }

    @Transactional(readOnly = true)
    @Override
    public Offer getById(Long id){
        return offerRepository.findById(id)
                .orElseThrow(() -> new NotFoundException(ErrorCode.OFFER_NOT_FOUND));
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Offer getForUpdate(Long id) {
        return offerRepository.findForUpdate(id).orElseThrow(() -> new NotFoundException(ErrorCode.OFFER_NOT_FOUND));
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Offer view(Offer offer, User user) {
        if (offer.getStatus() == OfferStatus.SENT && offer.getRecipient().getId().equals(user.getId())) {
            offer.setStatus(OfferStatus.VIEWED);
            offer.setViewedAt(Instant.now());
            return offerRepository.save(offer);
        }
        return offer;
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Offer create(
            User initiator, Lot targetLot, List<Long> offeredLotIds, String message
    ) throws LotNotFoundException {
        if (message != null && message.trim().length() > 500) {
            throw new BadRequestException();
        }
        message = message == null || message.isBlank() ? null : message.trim();
        Offer offer = new Offer();
        offer.setInitiator(initiator);
        offer.setRecipient(targetLot.getUser());
        offer.setTargetLot(targetLot);
        offer.setStatus(OfferStatus.SENT);
        offer.setMessage(message);
        offer.setCreatedAt(Instant.now());

        List<Long> lotIds = offeredLotIds != null ? offeredLotIds : List.of();
        for (Long lotId : lotIds) {
            Lot offeredLot = lotService.getForUpdate(lotId);
            if (!offeredLot.getUser().getId().equals(initiator.getId())) {
                throw new LotForbiddenException();
            }
            if (offeredLot.getStatus() != LotStatus.ACTIVE) {
                throw new LotConflictException();
            }
            offer.addItem(offeredLot);
        }

        offerMapper.snapshot(offer);
        Offer savedOffer = offerRepository.save(offer);
        Chat chat = chatService.create(initiator, targetLot.getUser(), targetLot, savedOffer, message);
        savedOffer.setChat(chat);
        offerRepository.save(savedOffer);

        notificationService.create(
                targetLot.getUser(),
                NotificationType.NEW_OFFER,
                NotificationPriority.IMPORTANT,
                "Вам поступило новое предложение обмена",
                "Вам поступило новое предложение обмена",
                offerLink(savedOffer)
        );

        return savedOffer;
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Offer accept(Offer offer, long recipientId) throws LotNotFoundException {
        offer.setStatus(OfferStatus.ACCEPTED);
        offer.setRespondedAt(Instant.now());

        List<Lot> lots = new ArrayList<>();
        lots.add(offer.getTargetLot());
        offer.getItems().stream()
                .map(OfferItem::getLot)
                .forEach(lots::add);
        lots.sort(Comparator.comparing(Lot::getId));
        for (Lot lot : lots) {
            Lot locked = lotService.getForUpdate(lot.getId());
            if (locked.getStatus() != LotStatus.ACTIVE && locked.getStatus() != LotStatus.ARCHIVED) {
                throw new LotConflictException();
            }
            locked.setStatus(LotStatus.IN_EXCHANGE);
        }
        offerMapper.snapshot(offer);
        Chat chat = offer.getChat();
        if (chat == null) {
            chat = chatService.create(offer.getInitiator(), offer.getRecipient(), offer.getTargetLot(), offer, null);
            offer.setChat(chat);
        }
        chat.setOffer(offer);
        chat.setArchivedAt(null);
        chatRepository.save(chat);
        List<Long> lotIds = lots.stream()
                .map(Lot::getId)
                .distinct()
                .toList();
        List<Offer> otherOffers = offerRepository.findOtherOffersByLotIds(
                offer.getId(), List.of(OfferStatus.SENT, OfferStatus.VIEWED), lotIds);

        for (Offer otherOffer : otherOffers) {
            rejectAndNotify(otherOffer, otherOffer.getInitiator().getId().equals(recipientId) ? otherOffer.getRecipient() : otherOffer.getInitiator());
        }

        notificationService.create(
                offer.getInitiator(),
                NotificationType.OFFER_ACCEPTED,
                NotificationPriority.IMPORTANT,
                "Ваше предложение по лоту " + offer.getTargetLot().getTitle() + " принято.",
                "Ваше предложение по лоту " + offer.getTargetLot().getTitle() + " принято.",
                offerLink(offer)
        );

        return offerRepository.save(offer);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Offer reject(Offer offer) {
        rejectAndNotify(offer, offer.getInitiator());
        return offerRepository.save(offer);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Offer cancel(Offer offer, User user) {
        offerMapper.snapshot(offer);
        offer.setStatus(OfferStatus.CANCELLED);
        offer.setClosedAt(Instant.now());
        notificationService.create(
                getAnotherParticipant(user, offer),
                NotificationType.OFFER_CANCELLED,
                NotificationPriority.INFO,
                "Предложение отменено",
                "Предложение отменено",
                offerLink(offer)
        );
        return offerRepository.save(offer);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Offer fail(Offer offer) {
        offer.setStatus(OfferStatus.CANCELLED);
        offer.setClosedAt(Instant.now());
        if (offer.getChat() != null) {
            offer.getChat().setArchivedAt(null);
            chatRepository.save(offer.getChat());
        }
        for (User participant : List.of(offer.getInitiator(), offer.getRecipient())) {
            notificationService.create(participant, NotificationType.OFFER_CANCELLED, NotificationPriority.INFO,
                    "Обмен отменен", "Обмен отменен. Лоты возвращены в активные", offerLink(offer));
        }

        Lot targetLot = offer.getTargetLot();
        targetLot.setStatus(LotStatus.ACTIVE);

        for (OfferItem offerItem : offer.getItems()) {
            offerItem.getLot().setStatus(LotStatus.ACTIVE);
        }

        return offerRepository.save(offer);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public Offer complete(Offer managedOffer, User authenticatedUser) {

        if (authenticatedUser.equals(managedOffer.getInitiator())) {
            managedOffer.setInitiatorCompleted(true);
        } else if (authenticatedUser.equals(managedOffer.getRecipient())) {
            managedOffer.setRecipientCompleted(true);
        }

        Boolean initiatorCompleted = managedOffer.getInitiatorCompleted();
        Boolean recipientCompleted = managedOffer.getRecipientCompleted();
        if((initiatorCompleted != null && initiatorCompleted && (recipientCompleted == null || !recipientCompleted))
                || ((initiatorCompleted == null || !initiatorCompleted) && recipientCompleted != null && recipientCompleted)){
            managedOffer.setStatus(OfferStatus.HALF_COMPLETED);
        }

        if (Boolean.TRUE.equals(managedOffer.getInitiatorCompleted())
                && Boolean.TRUE.equals(managedOffer.getRecipientCompleted())) {
            managedOffer.setStatus(OfferStatus.COMPLETED);
            managedOffer.setCompletedAt(Instant.now());

            managedOffer.setClosedAt(managedOffer.getCompletedAt());
            for (User participant : List.of(managedOffer.getInitiator(), managedOffer.getRecipient())) {
                notificationService.create(participant, NotificationType.OFFER_COMPLETED, NotificationPriority.INFO,
                        "Обмен завершен. Вы можете оставить отзыв", "Обмен завершен. Вы можете оставить отзыв", offerLink(managedOffer));
            }
            if (managedOffer.getChat() != null) {
                chatService.archive(managedOffer.getChat());
            }

            List<Lot> lots = new ArrayList<>();
            lots.add(managedOffer.getTargetLot());
            managedOffer.getItems().stream()
                    .map(OfferItem::getLot)
                    .forEach(lots::add);
            lots.forEach(lotService::updateToCompleted);
        }

        return offerRepository.save(managedOffer);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public void rejectOffersByLotAndDeleteLot(Lot lot, List<OfferItem> offerItems, List<Offer> offersAsTarget){
        User actionUser = lot.getUser();

        if(offerItems != null && !offerItems.isEmpty()) {
            for(OfferItem offerItem : offerItems){
                Offer offer = offerItem.getOffer();
                OfferStatus offerStatus = offer.getStatus();
                if(offerStatus == OfferStatus.SENT || offerStatus == OfferStatus.VIEWED){
                    rejectAndNotify(offer, getAnotherParticipant(actionUser, offer));
                    offerRepository.save(offer);
                }
            }
        }

        if(offersAsTarget != null && !offersAsTarget.isEmpty()){
            for(Offer offer : offersAsTarget){
                OfferStatus offerStatus = offer.getStatus();
                if(offerStatus == OfferStatus.SENT || offerStatus == OfferStatus.VIEWED){
                    rejectAndNotify(offer, getAnotherParticipant(actionUser, offer));
                    offerRepository.save(offer);
                }
            }
        }

        lotService.softDelete(lot);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public void rejectPendingOffersForLot(Lot lot) {
        Set<Offer> affected = new LinkedHashSet<>(lot.getOffersAsTarget());
        lot.getOffers().forEach(item -> affected.add(item.getOffer()));
        for (Offer offer : affected) {
            if (offer.getStatus() == OfferStatus.SENT || offer.getStatus() == OfferStatus.VIEWED) {
                rejectAndNotify(offer, getAnotherParticipant(lot.getUser(), offer));
                offerRepository.save(offer);
            }
        }
        lot.getChats().forEach(chatService::archive);
    }

    @Transactional(rollbackFor = Exception.class)
    @Override
    public void rejectPendingOffersForUser(User user) {
        List<Offer> offers = offerRepository.findPendingOffersByUserId(
                user.getId(),
                List.of(OfferStatus.SENT, OfferStatus.VIEWED)
        );

        for (Offer offer : offers) {
            rejectAndNotify(offer, getAnotherParticipant(user, offer));
        }

        offerRepository.saveAll(offers);
    }

    private User getAnotherParticipant(User user, Offer offer){
        if (Objects.equals(offer.getInitiator().getId(), user.getId())) {
            return offer.getRecipient();
        }

        return offer.getInitiator();
    }

    private void rejectAndNotify(Offer offer, User notificationRecipient) {
        offerMapper.snapshot(offer);
        offer.setStatus(OfferStatus.REJECTED);
        offer.setRespondedAt(Instant.now());
        offer.setClosedAt(offer.getRespondedAt());

        notificationService.create(
                notificationRecipient,
                NotificationType.OFFER_REJECTED,
                NotificationPriority.IMPORTANT,
                "Ваше предложение по лоту " + offer.getTargetLot().getTitle() + " отклонено.",
                "Ваше предложение по лоту " + offer.getTargetLot().getTitle() + " отклонено.",
                offerLink(offer)
        );
    }

    private String offerLink(Offer offer) {
        return "/offers/" + offer.getId();
    }
}
