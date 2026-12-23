package ru.urfu.exchangeProject.service;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import ru.urfu.exchangeProject.exception.customEx.news.LotNotFoundException;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.offer.Offer;
import ru.urfu.exchangeProject.model.offer.OfferDirection;
import ru.urfu.exchangeProject.model.offer.OfferItem;
import ru.urfu.exchangeProject.model.offer.OfferStatus;
import ru.urfu.exchangeProject.model.user.User;

import java.util.List;
import java.util.Set;

public interface OfferService {

    Page<Offer> getUserOffers(
            long userId,
            Set<OfferDirection> directions,
            Set<OfferStatus> statuses,
            Pageable pageable
    );

    java.util.Map<String, Long> getCounts(long userId);

    Offer getById(Long id);

    Offer getForUpdate(Long id);

    Offer view(Offer offer, User user);

    Offer create(
            User initiator,
            Lot targetLot,
            List<Long> offeredLotIds,
            String message
    ) throws LotNotFoundException;

    Offer accept(Offer offer, long recipientId) throws LotNotFoundException;

    Offer reject(Offer offer);

    Offer cancel(Offer offer, User user);

    Offer fail(Offer offer);

    Offer complete(Offer offer, User authenticatedUser);

    void rejectPendingOffersForLot(Lot lot);

    void rejectOffersByLotAndDeleteLot(Lot lot, List<OfferItem> offerItems, List<Offer> offersAsTarget);

    boolean isExchangeParticipant(long lotId, long userId);

    void rejectPendingOffersForUser(User user);
}