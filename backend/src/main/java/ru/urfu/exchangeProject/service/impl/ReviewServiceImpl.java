package ru.urfu.exchangeProject.service.impl;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.urfu.exchangeProject.dto.exceptions.ErrorCode;
import ru.urfu.exchangeProject.dto.review.ReviewCreateRequest;
import ru.urfu.exchangeProject.dto.review.ReviewStatistics;
import ru.urfu.exchangeProject.dto.review.ReviewUpdateRequest;
import ru.urfu.exchangeProject.exception.customEx.NotFoundException;
import ru.urfu.exchangeProject.model.notification.NotificationPriority;
import ru.urfu.exchangeProject.model.notification.NotificationType;
import ru.urfu.exchangeProject.model.offer.Offer;
import ru.urfu.exchangeProject.model.review.Review;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.repository.ReviewRepository;
import ru.urfu.exchangeProject.service.NotificationService;
import ru.urfu.exchangeProject.service.ReviewService;

import java.time.Duration;
import java.time.Instant;

@Service
public class ReviewServiceImpl implements ReviewService {

    private final ReviewRepository reviewRepository;
    private final NotificationService notificationService;

    @Autowired
    public ReviewServiceImpl(
            ReviewRepository reviewRepository,
            NotificationService notificationService
    ) {
        this.reviewRepository = reviewRepository;
        this.notificationService = notificationService;
    }

    @Transactional(readOnly = true)
    @Override
    public Review getById(Long id) {
        return reviewRepository.findById(id)
                .orElseThrow(() -> new NotFoundException(ErrorCode.REVIEW_NOT_FOUND));
    }

    @Transactional(readOnly = true)
    @Override
    public Page<Review> getUserReviews(Long recipientId, Pageable pageable) {
        return reviewRepository.findAllByRecipient_Id(recipientId, pageable);
    }

    @Transactional(readOnly = true)
    @Override
    public Page<Review> getWrittenReviews(Long authorId, Pageable pageable) {
        return reviewRepository.findAllByAuthor_Id(authorId, pageable);
    }

    @Transactional(readOnly = true)
    @Override
    public java.util.Map<Integer, Long> getDistribution(Long recipientId) {
        java.util.Map<Integer, Long> counts = new java.util.LinkedHashMap<>();
        for (int rating = 1; rating <= 5; rating++) counts.put(rating, 0L);
        reviewRepository.countRatings(recipientId).forEach(item -> counts.put(item.getRating().intValue(), item.getCount()));
        return counts;
    }

    @Transactional(readOnly = true)
    @Override
    public Long getReviewId(Long authorId, Long offerId) {
        return reviewRepository.findByAuthor_IdAndOffer_Id(authorId, offerId).map(Review::getId).orElse(null);
    }

    @Transactional(readOnly = true)
    @Override
    public boolean getByAuthorIdAndOfferId(Long authorId, Long offerId){
        return reviewRepository.existsByAuthor_IdAndOffer_Id(authorId, offerId);
    }

    @Override
    public User getReviewRecipient(User authenticatedUser, Offer offer){
        User initiator = offer.getInitiator();
        User recipient = offer.getRecipient();
        if(authenticatedUser.equals(initiator)){
            return recipient;
        } else if (authenticatedUser.equals(recipient)){
            return initiator;
        }
        return null;
    }

    @Transactional(readOnly = true)
    @Override
    public ReviewStatistics getReviewStatistics(Long recipientId){
        return reviewRepository.getStatisticsByRecipientId(recipientId);
    }

    @Transactional
    @Override
    public Review create(
            ReviewCreateRequest reviewCreateRequest, Offer offer, User authenticatedUser, User reviewRecipient) {
        Review review = new Review();
        review.setAuthor(authenticatedUser);
        review.setRecipient(reviewRecipient);
        review.setOffer(offer);
        review.setRating(reviewCreateRequest.rating());
        java.util.List<ru.urfu.exchangeProject.model.lot.Lot> received = authenticatedUser.getId().equals(offer.getInitiator().getId())
                ? java.util.List.of(offer.getTargetLot())
                : offer.getItems().stream().map(ru.urfu.exchangeProject.model.offer.OfferItem::getLot).toList();
        review.setLot(received.get(0));
        review.setLots(new java.util.ArrayList<>(received));

        String text = reviewCreateRequest.text();
        review.setText(text != null && !text.isBlank() ? text.trim() : null);

        Instant now = Instant.now();
        review.setCreatedAt(now);
        review.setUpdatedAt(now);
        review.setLockedAt(now.plus(Duration.ofHours(24)));

        Review saved = reviewRepository.save(review);
        notificationService.create(
                reviewRecipient,
                NotificationType.NEW_REVIEW,
                NotificationPriority.IMPORTANT,
                "На Вас оставили новый отзыв",
                "На Вас оставили новый отзыв",
                "/users/" + reviewRecipient.getId() + "#review-" + saved.getId()
        );

        return saved;
    }

    @Transactional
    @Override
    public Review update(Review review, ReviewUpdateRequest reviewUpdateRequest) {
        Short rating = reviewUpdateRequest.rating();
        if(rating != null){
            review.setRating(rating);
        }
        String text = reviewUpdateRequest.text();
        if(text != null){
            review.setText(text);
        }
        review.setUpdatedAt(Instant.now());
        return reviewRepository.save(review);
    }

    @Transactional
    @Override
    public void delete(Review review) {
        reviewRepository.delete(review);
    }
}
