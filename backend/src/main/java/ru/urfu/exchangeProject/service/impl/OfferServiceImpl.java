package ru.urfu.exchangeProject.service.impl;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.urfu.exchangeProject.dto.exceptions.ErrorCode;
import ru.urfu.exchangeProject.exception.customEx.NotFoundException;
import ru.urfu.exchangeProject.exception.customEx.news.LotNotFoundException;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.lot.LotStatus;
import ru.urfu.exchangeProject.model.notification.NotificationPriority;
import ru.urfu.exchangeProject.model.notification.NotificationType;
import ru.urfu.exchangeProject.model.offer.Offer;
import ru.urfu.exchangeProject.model.offer.OfferItem;
import ru.urfu.exchangeProject.model.offer.OfferStatus;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.repository.OfferRepository;
import ru.urfu.exchangeProject.service.LotService;
import ru.urfu.exchangeProject.service.NotificationService;
import ru.urfu.exchangeProject.service.OfferService;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import jakarta.persistence.criteria.Predicate;
import ru.urfu.exchangeProject.model.offer.OfferDirection;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Set;

@Service
public class OfferServiceImpl implements OfferService {

    private final OfferRepository offerRepository;
    private final LotService lotService;
    private final NotificationService notificationService;

    @Autowired
    public OfferServiceImpl(
            OfferRepository offerRepository,
            LotService lotService,
            NotificationService notificationService
    ) {
        this.offerRepository = offerRepository;
        this.lotService = lotService;
        this.notificationService = notificationService;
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

            return criteriaBuilder.and(predicates.toArray(new Predicate[0]));
        };

        return offerRepository.findAll(specification, pageable);
    }

    @Transactional(readOnly = true)
    @Override
    public Offer getById(Long id){
        return offerRepository.findById(id)
                .orElseThrow(() -> new NotFoundException(ErrorCode.OFFER_NOT_FOUND));
    }

    @Transactional
    @Override
    public Offer create(
            User initiator, Lot targetLot, List<Long> offeredLotIds, String message
    ) throws LotNotFoundException {
        Offer offer = new Offer();
        offer.setInitiator(initiator);
        offer.setRecipient(targetLot.getUser());
        offer.setTargetLot(targetLot);
        offer.setStatus(OfferStatus.SENT);
        offer.setMessage(message);
        offer.setCreatedAt(Instant.now());

        List<Long> lotIds = offeredLotIds != null ? offeredLotIds : List.of();
        for (Long lotId : lotIds) {
            Lot offeredLot = lotService.getById(lotId);
            offer.addItem(offeredLot);
        }

        notificationService.create(
                targetLot.getUser(),
                NotificationType.NEW_OFFER,
                NotificationPriority.IMPORTANT,
                "Вам поступило новое предложение обмена",
                "Вам поступило новое предложение обмена",
                null
        );

        return offerRepository.save(offer);
    }

    @Transactional
    @Override
    public Offer accept(Offer offer, long recipientId) {
        offer.setStatus(OfferStatus.ACCEPTED);
        offer.setRespondedAt(Instant.now());

        List<Lot> lots = new ArrayList<>();
        lots.add(offer.getTargetLot());
        offer.getItems().stream()
                .map(OfferItem::getLot)
                .forEach(lots::add);
        for (Lot lot : lots) {
            lot.setStatus(LotStatus.IN_EXCHANGE);
        }
        List<Long> lotIds = lots.stream()
                .map(Lot::getId)
                .distinct()
                .toList();
        List<Offer> otherOffers = offerRepository.findOtherOffersByLotIds(
                offer.getId(), List.of(OfferStatus.SENT, OfferStatus.VIEWED), lotIds);

        for (Offer otherOffer : otherOffers) {
            otherOffer.setStatus(OfferStatus.REJECTED);
        }

        notificationService.create(
                offer.getInitiator(),
                NotificationType.OFFER_ACCEPTED,
                NotificationPriority.IMPORTANT,
                "Ваше предложение по лоту " + offer.getTargetLot().getTitle() + " принято.",
                "Ваше предложение по лоту " + offer.getTargetLot().getTitle() + " принято.",
                null
        );

        return offerRepository.save(offer);
    }

    @Transactional
    @Override
    public Offer reject(Offer offer) {
        offer.setStatus(OfferStatus.REJECTED);
        offer.setRespondedAt(Instant.now());

        notificationService.create(
                offer.getInitiator(),
                NotificationType.OFFER_REJECTED,
                NotificationPriority.IMPORTANT,
                "Ваше предложение по лоту " + offer.getTargetLot().getTitle() + " отклонено.",
                "Ваше предложение по лоту " + offer.getTargetLot().getTitle() + " отклонено.",
                null
        );

        return offerRepository.save(offer);
    }

    @Transactional
    @Override
    public Offer cancel(Offer offer, User user) {
        offer.setStatus(OfferStatus.CANCELLED);
        notificationService.create(
                getAnotherParticipant(user, offer),
                NotificationType.OFFER_CANCELLED,
                NotificationPriority.INFO,
                "Обмен отменен. Лоты возвращены в активные",
                "Обмен отменен. Лоты возвращены в активные",
                null
        );
        return offerRepository.save(offer);
    }

    @Transactional
    @Override
    public Offer fail(Offer offer) {
        offer.setStatus(OfferStatus.CANCELLED);

        Lot targetLot = offer.getTargetLot();
        targetLot.setStatus(LotStatus.ACTIVE);

        for (OfferItem offerItem : offer.getItems()) {
            offerItem.getLot().setStatus(LotStatus.ACTIVE);
        }

        return offerRepository.save(offer);
    }

    @Transactional
    @Override
    public Offer complete(Offer managedOffer, User authenticatedUser) {
        User anotherParticipant = getAnotherParticipant(authenticatedUser, managedOffer);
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

            notificationService.create(
                    anotherParticipant,
                    NotificationType.OFFER_COMPLETED,
                    NotificationPriority.INFO,
                    "Обмен завершен. Вы можете оставить отзыв",
                    "Обмен завершен. Вы можете оставить отзыв",
                    null
            );

            List<Lot> lots = new ArrayList<>();
            lots.add(managedOffer.getTargetLot());
            managedOffer.getItems().stream()
                    .map(OfferItem::getLot)
                    .forEach(lots::add);
            lots.forEach(lotService::updateToCompleted);
        }

        return offerRepository.save(managedOffer);
    }

    @Transactional
    @Override
    public void rejectOffersByLotAndDeleteLot(Lot lot, List<OfferItem> offerItems, List<Offer> offersAsTarget){
        if(offerItems != null && !offerItems.isEmpty()) {
            for(OfferItem offerItem : offerItems){
                Offer offer = offerItem.getOffer();
                OfferStatus offerStatus = offer.getStatus();
                if(offerStatus == OfferStatus.SENT || offerStatus == OfferStatus.VIEWED){
                    reject(offer);
                }
            }
        }
        if(offersAsTarget != null && !offersAsTarget.isEmpty()){
            for(Offer offer : offersAsTarget){
                OfferStatus offerStatus = offer.getStatus();
                if(offerStatus == OfferStatus.SENT || offerStatus == OfferStatus.VIEWED){
                    reject(offer);
                }
            }
        }

        lotService.softDelete(lot);
    }

    @Transactional
    @Override
    public void rejectPendingOffersForUser(User user) {
        List<Offer> offers = offerRepository.findPendingOffersByUserId(
                user.getId(),
                List.of(OfferStatus.SENT, OfferStatus.VIEWED)
        );

        Instant now = Instant.now();

        for (Offer offer : offers) {
            User anotherParticipant = getAnotherParticipant(user, offer);

            offer.setStatus(OfferStatus.REJECTED);
            offer.setRespondedAt(now);

            notificationService.create(
                    offer.getInitiator(),
                    NotificationType.OFFER_REJECTED,
                    NotificationPriority.IMPORTANT,
                    "Ваше предложение по лоту " + offer.getTargetLot().getTitle() + " отклонено.",
                    "Ваше предложение по лоту " + offer.getTargetLot().getTitle() + " отклонено.",
                    null
            );
        }

        offerRepository.saveAll(offers);
    }

    private User getAnotherParticipant(User user, Offer offer){
        if (Objects.equals(offer.getInitiator().getId(), user.getId())) {
            return offer.getRecipient();
        }

        return offer.getInitiator();
    }
}