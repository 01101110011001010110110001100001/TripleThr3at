

#include "training_zone.hpp"

#include <opencv2/imgproc.hpp>
// OpenCV 5 moved pointPolygonTest, contourArea and isContourConvex to geometry.
#if __has_include(<opencv2/geometry.hpp>)
#include <opencv2/geometry.hpp>
#endif
#include <algorithm>
#include <cmath>
#include <string>

using namespace std;

// Reset all training zone data
void TrainingZone::reset()
{
    polygon_.clear();

    stable_ = 0;
    height_ = 0.0f;

    anchor_ = cv::Point2f(0, 0);
    size_ = cv::Size(0, 0);

    status_ = Status::Waiting;

    leftAnkle_ = cv::Point2f(0, 0);
    rightAnkle_ = cv::Point2f(0, 0);

    anklesAvailable_ = false;

    outsideFrames_ = 0;

    confidence_ = 0.0f;

    feedback_ = "Waiting for player";
}

// Check if a point is inside the zone
bool TrainingZone::contains(
    cv::Point2f point
) const
{
    if (polygon_.empty() ||
        !isfinite(point.x) ||
        !isfinite(point.y)) {

        return false;
    }

    return cv::pointPolygonTest(
        polygon_,
        point,
        false
    ) >= 0;
}

// Update training zone and player position
void TrainingZone::update(
    cv::Size size,
    const cv::Rect& body,
    cv::Point left,
    cv::Point right,
    bool valid,
    float confidence
)
{
    // Reject invalid camera dimensions
    if (size.width <= 0 ||
        size.height <= 0) {

        reset();

        feedback_ = "Invalid camera frame";

        return;
    }

    // Reset if camera resolution changes
    if (size != size_) {

        reset();

        size_ = size;
    }

    // Camera boundaries
    const cv::Rect bounds(
        0,
        0,
        size.width,
        size.height
    );

    // Verify ankle visibility
    valid = valid &&
            bounds.contains(left) &&
            bounds.contains(right);

    // Handle missing player detection
    if (!valid) {

        stable_ = 0;
        outsideFrames_ = 0;

        anklesAvailable_ = false;

        confidence_ = 0.0f;

        status_ = polygon_.empty()
            ? Status::Waiting
            : Status::Unknown;

        feedback_ =
            "Both ankles must be visible";

        return;
    }

    // Store current measurement confidence
    confidence_ = isfinite(confidence)
        ? clamp(confidence, 0.0f, 1.0f)
        : 0.0f;

    // PoseTracker already smooths the keypoints
    leftAnkle_ = cv::Point2f(left);
    rightAnkle_ = cv::Point2f(right);

    anklesAvailable_ = true;

    // Initialize stationary training zone
    if (polygon_.empty()) {

        status_ = Status::Waiting;

        // Validate player bounding box
        if (body.empty()) {

            stable_ = 0;

            feedback_ =
                "Player bounding box unavailable";

            return;
        }

        // Calculate apparent player height
        const float h =
            static_cast<float>(body.height);

        // Player must not be too far away
        if (h < minimumBodyHeight_ * size.height) {

            stable_ = 0;

            feedback_ =
                "Move closer to the camera";

            return;
        }

        // Player must not fill the entire frame
        if (h > maximumBodyHeight_ * size.height) {

            stable_ = 0;

            feedback_ =
                "Move farther from the camera";

            return;
        }

        // Find midpoint between ankles
        const cv::Point2f center =
            (leftAnkle_ + rightAnkle_) * 0.5f;

        // Verify ankles are near the lower body
        if (center.y < body.y + 0.65f * h) {

            stable_ = 0;

            feedback_ =
                "Lower body position uncertain";

            return;
        }

        // Require visible floor below the ankles
        const float availableFloor =
            size.height - 1.0f -
            max(leftAnkle_.y, rightAnkle_.y);

        if (availableFloor < 0.04f * h) {

            stable_ = 0;

            feedback_ =
                "Show more floor below your feet";

            return;
        }

        // Check initial player stability
        if (stable_ == 0 ||
            cv::norm(center - anchor_) > 0.05f * h ||
            abs(h - height_) > 0.10f * h) {

            anchor_ = center;

            height_ = h;

            stable_ = 1;

        } else {

            // Smooth initial calibration reference
            anchor_ =
                anchor_ * 0.7f +
                center * 0.3f;

            height_ =
                height_ * 0.7f +
                h * 0.3f;

            ++stable_;
        }

        // Display initialization progress
        feedback_ =
            "Stand still: " +
            to_string(
                min(
                    stable_,
                    requiredStableFrames_
                )
            ) +
            "/" +
            to_string(requiredStableFrames_);

        // Wait for stable player position
        if (stable_ < requiredStableFrames_) {

            return;
        }

        // Camera boundaries
        const float maxX =
            size.width - 1.0f;

        const float maxY =
            size.height - 1.0f;

        // Calculate current stance width
        const float stanceWidth =
            abs(leftAnkle_.x - rightAnkle_.x);

        // Scale zone using player height and stance
        const float desiredHalfWidth = max(
            0.65f * height_,
            1.00f * stanceWidth
        );

        // Limit zone width to camera dimensions
        const float halfWidth = min(
            desiredHalfWidth,
            0.45f * size.width
        );

        // Back boundary
        const float top = clamp(
            min(
                anchor_.y - 0.16f * height_,
                min(leftAnkle_.y, rightAnkle_.y)
                    - 0.03f * height_
            ),
            0.0f,
            maxY
        );

        // Front boundary
        const float bottom = clamp(
            max(
                anchor_.y + 0.26f * height_,
                max(leftAnkle_.y, rightAnkle_.y)
                    + 0.03f * height_
            ),
            0.0f,
            maxY
        );

        // Upper left corner
        const float topLeft = clamp(
            anchor_.x - halfWidth * 0.75f,
            0.0f,
            maxX
        );

        // Upper right corner
        const float topRight = clamp(
            anchor_.x + halfWidth * 0.75f,
            0.0f,
            maxX
        );

        // Lower left corner
        const float bottomLeft = clamp(
            anchor_.x - halfWidth,
            0.0f,
            maxX
        );

        // Lower right corner
        const float bottomRight = clamp(
            anchor_.x + halfWidth,
            0.0f,
            maxX
        );

        // Create stationary floor trapezoid
        vector<cv::Point> proposed = {

            {
                cvRound(topLeft),
                cvRound(top)
            },

            {
                cvRound(topRight),
                cvRound(top)
            },

            {
                cvRound(bottomRight),
                cvRound(bottom)
            },

            {
                cvRound(bottomLeft),
                cvRound(bottom)
            }
        };

        // Minimum zone area relative to player size
        const double minimumArea = max(
            100.0,
            0.01 * height_ * height_
        );

        // Reject collapsed training zones
        if (cv::contourArea(proposed) < minimumArea ||
            !cv::isContourConvex(proposed)) {

            stable_ = 0;

            feedback_ =
                "Not enough visible training space";

            return;
        }

        // Verify both ankles fit inside proposed zone
        const bool leftFits =
            cv::pointPolygonTest(
                proposed,
                leftAnkle_,
                false
            ) >= 0;

        const bool rightFits =
            cv::pointPolygonTest(
                proposed,
                rightAnkle_,
                false
            ) >= 0;

        if (!leftFits || !rightFits) {

            stable_ = 0;

            feedback_ =
                "Center yourself in the camera";

            return;
        }

        // Lock stationary training zone
        polygon_ = proposed;

        status_ = Status::Inside;

        outsideFrames_ = 0;

        feedback_ = "Training zone initialized";
    }

    // Scale tolerance relative to player height
    const double tolerance = max(
        2.0,
        static_cast<double>(
            boundaryTolerance_ * height_
        )
    );

    // Measure ankle distance from zone boundaries
    const double leftDistance =
        cv::pointPolygonTest(
            polygon_,
            leftAnkle_,
            true
        );

    const double rightDistance =
        cv::pointPolygonTest(
            polygon_,
            rightAnkle_,
            true
        );

    // Allow small keypoint prediction errors
    const bool leftInside =
        leftDistance >= -tolerance;

    const bool rightInside =
        rightDistance >= -tolerance;

    // Both ankles are inside
    if (leftInside && rightInside) {

        outsideFrames_ = 0;

        status_ = Status::Inside;

        feedback_ =
            "Player inside training zone";

    } else {

        // Count consecutive outside detections
        outsideFrames_ = min(
            outsideFrames_ + 1,
            requiredOutsideFrames_
        );

        // Confirm boundary violation
        if (outsideFrames_ >= requiredOutsideFrames_) {

            status_ = Status::Outside;

            feedback_ =
                "Return to training zone";

        } else {

            status_ = Status::Unknown;

            feedback_ =
                "Checking boundary violation";
        }
    }
}

// Return structured computer vision measurements
ZoneMeasurements TrainingZone::measurements() const
{
    ZoneMeasurements result;

    result.initialized = initialized();

    result.corners = polygon_;

    switch (status_) {

        case Status::Waiting:

            result.status = ZoneStatus::Waiting;

            break;

        case Status::Unknown:

            result.status = ZoneStatus::Unknown;

            break;

        case Status::Inside:

            result.status = ZoneStatus::Inside;

            result.confidence = confidence_;

            result.playerInside.value = true;

            result.playerInside.confidence =
                confidence_;

            break;

        case Status::Outside:

            result.status = ZoneStatus::Outside;

            result.confidence = confidence_;

            result.playerInside.value = false;

            result.playerInside.confidence =
                confidence_;

            break;
    }

    // Puck measurements remain unavailable
    // until puck tracking is implemented

    return result;
}

// Draw training zone on camera feed
void TrainingZone::draw(cv::Mat& image) const
{
    if (image.empty()) {

        return;
    }

    // Default waiting color
    cv::Scalar color(
        0, 220, 255
    );

    string text =
        "Zone: " + feedback_;

    // Draw initialized training zone
    if (!polygon_.empty()) {

        // Green: player inside
        if (status_ == Status::Inside) {

            color = cv::Scalar(0, 255, 0);

            text = "Zone: INSIDE";

        // Red: confirmed boundary violation
        } else if (status_ == Status::Outside) {

            color = cv::Scalar(0, 0, 255);

            text = "Zone: OUTSIDE";

        // Yellow: uncertain player position
        } else {

            text = "Zone: " + feedback_;
        }

        // Create transparent overlay
        cv::Mat overlay = image.clone();

        // Fill training area
        cv::fillConvexPoly(
            overlay,
            polygon_,
            color
        );

        // Blend with camera feed
        cv::addWeighted(
            overlay,
            0.15,
            image,
            0.85,
            0,
            image
        );

        // Draw zone boundaries
        cv::polylines(
            image,
            vector<vector<cv::Point>>{
                polygon_
            },
            true,
            color,
            3,
            cv::LINE_AA
        );

        // Mark zone corners
        for (const auto& corner : polygon_) {

            cv::circle(
                image,
                corner,
                4,
                color,
                -1
            );
        }

        // Draw ankle positions in cyan
        if (anklesAvailable_) {

            cv::circle(
                image,
                cv::Point(leftAnkle_),
                7,
                cv::Scalar(255, 255, 0),
                2
            );

            cv::circle(
                image,
                cv::Point(rightAnkle_),
                7,
                cv::Scalar(255, 255, 0),
                2
            );
        }
    }

    // Display training zone status
    cv::putText(
        image,
        text,
        cv::Point(10, 45),
        cv::FONT_HERSHEY_SIMPLEX,
        0.55,
        color,
        2,
        cv::LINE_AA
    );
}
