package ru.urfu.exchangeProject.mapper;

import org.springframework.stereotype.Component;
import ru.urfu.exchangeProject.dto.review.ReviewCommentResponse;
import ru.urfu.exchangeProject.dto.review.ReviewResponse;
import ru.urfu.exchangeProject.model.review.Review;
import ru.urfu.exchangeProject.model.review.ReviewComment;

@Component
public class ReviewMapper {

    public ReviewResponse mapToReviewResponse(Review review){
        return new ReviewResponse(
                review.getId(),
                review.getAuthor().getId(),
                review.getRecipient().getId(),
                review.getLot().getId(),
                review.getOffer().getId(),
                review.getRating(),
                review.getText(),
                review.getCreatedAt(),
                review.getUpdatedAt(),
                review.getLockedAt(),
                review.getAuthor().getName(),
                review.getRecipient().getName(),
                review.getLots().stream().sorted(java.util.Comparator.comparing(ru.urfu.exchangeProject.model.lot.Lot::getId))
                        .map(lot -> new ReviewResponse.LotRef(lot.getId(), lot.getTitle())).toList(),
                review.getComments().stream().sorted(java.util.Comparator.comparing(ReviewComment::getCreatedAt).thenComparing(ReviewComment::getId))
                        .map(this::mapToReviewCommentResponse).toList()
        );
    }

    public ReviewCommentResponse mapToReviewCommentResponse(ReviewComment reviewComment){
        return new ReviewCommentResponse(
                reviewComment.getId(),
                reviewComment.getAuthor().getId(),
                reviewComment.getReview().getId(),
                reviewComment.getText(),
                reviewComment.getCreatedAt()
        );
    }
}
