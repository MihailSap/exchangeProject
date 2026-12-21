package ru.urfu.exchangeProject.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import ru.urfu.exchangeProject.model.category.Category;

import java.util.List;

public interface CategoryRepository extends JpaRepository<Category, Long> {

    boolean existsBySlug(String slug);

    boolean existsBySlugAndIdNot(String slug, Long id);

    boolean existsByParent_Id(Long parentId);

    List<Category> findByActive(boolean active);

    List<Category> findByActiveAndParentIsNull(boolean active);

    List<Category> findByParentIsNull();

    @Query("""
            SELECT CASE WHEN COUNT(l) > 0 THEN true ELSE false END
            FROM Lot l
            WHERE l.category.id = :categoryId
            """)
    boolean existsLotsByCategoryId(@Param("categoryId") Long categoryId);

    @Query("""
            SELECT CASE WHEN COUNT(w) > 0 THEN true ELSE false END
            FROM Want w
            WHERE w.category.id = :categoryId
            """)
    boolean existsWantsByCategoryId(@Param("categoryId") Long categoryId);
}
