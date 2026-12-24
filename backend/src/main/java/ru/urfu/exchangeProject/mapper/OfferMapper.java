package ru.urfu.exchangeProject.mapper;

import org.springframework.stereotype.Component;
import ru.urfu.exchangeProject.dto.offer.OfferLotResponse;
import ru.urfu.exchangeProject.dto.offer.OfferParticipantResponse;
import ru.urfu.exchangeProject.dto.offer.OfferResponse;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.offer.Offer;
import ru.urfu.exchangeProject.model.offer.OfferItem;
import ru.urfu.exchangeProject.model.user.User;

import java.util.List;

@Component
public class OfferMapper {
    private final ru.urfu.exchangeProject.service.ReviewService reviewService;
    private final com.fasterxml.jackson.databind.ObjectMapper objectMapper;

    public OfferMapper(ru.urfu.exchangeProject.service.ReviewService reviewService, com.fasterxml.jackson.databind.ObjectMapper objectMapper) {
        this.reviewService = reviewService;
        this.objectMapper = objectMapper;
    }

    public OfferResponse mapToOfferResponse(Offer offer, Long viewerId) {


        List<OfferLotResponse> offerLots = offer.getItems()
                .stream()
                .map(item -> snapshotOrLive(offer, item.getLotSnapshot(), item.getLot()))
                .toList();

        return new OfferResponse(
                offer.getId(),
                mapToOfferParticipantResponse(offer.getInitiator()),
                mapToOfferParticipantResponse(offer.getRecipient()),
                snapshotOrLive(offer, offer.getTargetSnapshot(), offer.getTargetLot()),
                offerLots,
                offer.getStatus(),
                offer.getInitiatorCompleted(),
                offer.getRecipientCompleted(),
                offer.getCreatedAt(),
                offer.getViewedAt(),
                offer.getCompletedAt(),
                offer.getRespondedAt(),
                offer.getMessage(),
                offer.getClosedAt(),
                offer.getChat() == null ? null : offer.getChat().getId(),
                viewerId == null ? null : reviewService.getReviewId(viewerId, offer.getId())
        );
    }

    public OfferResponse mapToOfferResponse(Offer offer) { return mapToOfferResponse(offer, null); }

    private OfferParticipantResponse mapToOfferParticipantResponse(User user) {
        return new OfferParticipantResponse(
                user.getId(),
                user.getName(),
                user.getAvatarUrl()
        );
    }

    public void snapshot(Offer offer) {
        try {
            offer.setTargetSnapshot(objectMapper.writeValueAsString(mapToOfferLotResponse(offer.getTargetLot())));
            for (OfferItem item : offer.getItems()) item.setLotSnapshot(objectMapper.writeValueAsString(mapToOfferLotResponse(item.getLot())));
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException("Не удалось сохранить данные предложения", e);
        }
    }

    private OfferLotResponse snapshotOrLive(Offer offer, String snapshot, Lot lot) {
        if (snapshot != null && offer.getStatus() != ru.urfu.exchangeProject.model.offer.OfferStatus.SENT && offer.getStatus() != ru.urfu.exchangeProject.model.offer.OfferStatus.VIEWED) {
            try { return objectMapper.readValue(snapshot, OfferLotResponse.class); }
            catch (com.fasterxml.jackson.core.JsonProcessingException e) { throw new IllegalStateException("Некорректная история предложения", e); }
        }
        return mapToOfferLotResponse(lot);
    }

    private OfferLotResponse mapToOfferLotResponse(Lot lot) {
        return new OfferLotResponse(
                lot.getId(),
                lot.getTitle(),
                lot.getLotPhotoDataList().stream().min(java.util.Comparator.comparing(ru.urfu.exchangeProject.model.lot.LotPhoto::getPosition, java.util.Comparator.nullsLast(java.util.Comparator.naturalOrder())).thenComparing(ru.urfu.exchangeProject.model.lot.LotPhoto::getId))
                        .map(ru.urfu.exchangeProject.model.lot.LotPhoto::getName).orElse(null),
                lot.getEstimatedCost(),
                lot.getCategory() == null ? null : lot.getCategory().getName(),
                lot.getRegion(),
                lot.getStatus()
        );
    }
}
