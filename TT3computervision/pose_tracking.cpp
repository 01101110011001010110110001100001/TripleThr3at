
#include "ort_session.hpp"
#include "pose_tracking.hpp"

#include <iostream>
#include <cstdlib>
#include <vector>
#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <opencv2/opencv.hpp>
#include <opencv2/dnn/dnn.hpp>

using namespace std;

// Connections between YOLO's 17 body keypoints
const vector<pair<int, int>> skeleton = {
    {5, 6},    // Shoulders
    {5, 7},    // Left upper arm
    {7, 9},    // Left forearm
    {6, 8},    // Right upper arm
    {8, 10},   // Right forearm
    {5, 11},   // Left torso
    {6, 12},   // Right torso
    {11, 12},  // Hips
    {11, 13},  // Left thigh
    {13, 15},  // Left lower leg
    {12, 14},  // Right thigh
    {14, 16}   // Right lower leg
};

// Initialize ONNX Runtime and load YOLO Pose
PoseTracker::PoseTracker(
    const string& modelPath
)
    : env_(ORT_LOGGING_LEVEL_WARNING, "TripleThr3at"),
      memoryInfo_(
          Ort::MemoryInfo::CreateCpu(
              OrtArenaAllocator,
              OrtMemTypeDefault
          )
      )
{
    const auto configure = [](Ort::SessionOptions& options) {

        options.SetGraphOptimizationLevel(
            GraphOptimizationLevel::ORT_ENABLE_ALL
        );

        // Optional CPU thread tuning for benchmarking
        if (const char* setting = std::getenv("TT3_POSE_THREADS")) {
            const int threads = std::atoi(setting);

            if (threads >= 1 && threads <= 16) {
                options.SetIntraOpNumThreads(threads);
            }
        }
    };

    session_ = createOrtSession(
        env_,
        modelPath.c_str(),
        options_,
        configure,
        "YOLO Pose"
    );

    Ort::AllocatorWithDefaultOptions allocator;

    auto inputName =
        session_.GetInputNameAllocated(0, allocator);

    auto outputName =
        session_.GetOutputNameAllocated(0, allocator);

    inputName_ = inputName.get();
    outputName_ = outputName.get();

    cout << "YOLO Pose model loaded successfully."
         << endl;
}

// Reset previous tracking data
void PoseTracker::reset()
{
    previousKeypoints_ = {};
    previousFrameSize_ = cv::Size();
}

// Calculate the angle between three body joints
Measurement<float> PoseTracker::calculateAngle(
    const BodyKeypoint& first,
    const BodyKeypoint& middle,
    const BodyKeypoint& last
) const
{
    Measurement<float> result;

    result.confidence = min({
        first.confidence,
        middle.confidence,
        last.confidence
    });

    // Return unavailable if a joint is missing
    if (!first.visible ||
        !middle.visible ||
        !last.visible) {

        return result;
    }

    cv::Point2f a =
        first.position - middle.position;

    cv::Point2f b =
        last.position - middle.position;

    double magnitudeA = cv::norm(a);
    double magnitudeB = cv::norm(b);

    // Reject invalid joint positions
    if (magnitudeA < 1.0 ||
        magnitudeB < 1.0) {

        return result;
    }

    double dot = a.dot(b);

    double cosine = dot /
        (magnitudeA * magnitudeB);

    cosine = clamp(cosine, -1.0, 1.0);

    result.value = static_cast<float>(
        acos(cosine) * 180.0 / CV_PI
    );

    return result;
}

// Stabilize body keypoints between frames
void PoseTracker::smoothKeypoints(
    PoseMeasurements& pose
)
{
    for (int i = 0; i < 17; i++) {

        BodyKeypoint& current =
            pose.keypoints[i];

        BodyKeypoint& previous =
            previousKeypoints_[i];

        // Do not reuse unavailable keypoints
        if (!current.visible) {

            previous = BodyKeypoint{};
            continue;
        }

        // Smooth continuously visible keypoints
        if (previous.visible) {

            current.position =
                previous.position *
                    (1.0f - smoothingFactor_) +

                current.position *
                    smoothingFactor_;
        }

        previous = current;
    }
}

// Calculate computer vision measurements
void PoseTracker::calculateMeasurements(
    PoseMeasurements& pose
) const
{
    const auto& joints = pose.keypoints;

    // Estimate downward head orientation
    pose.headPitchRatio =
        calculateHeadPitchRatio(pose);

    // Left knee angle
    pose.leftKneeAngle = calculateAngle(
        joints[11],
        joints[13],
        joints[15]
    );

    // Right knee angle
    pose.rightKneeAngle = calculateAngle(
        joints[12],
        joints[14],
        joints[16]
    );

    // Left elbow angle
    pose.leftElbowAngle = calculateAngle(
        joints[5],
        joints[7],
        joints[9]
    );

    // Right elbow angle
    pose.rightElbowAngle = calculateAngle(
        joints[6],
        joints[8],
        joints[10]
    );

    // Stance width confidence
    pose.stanceWidthPixels.confidence = min(
        joints[15].confidence,
        joints[16].confidence
    );

    // Calculate distance between ankles
    if (joints[15].visible &&
        joints[16].visible) {

        float stanceWidth =
            static_cast<float>(
                cv::norm(
                    joints[15].position -
                    joints[16].position
                )
            );

        pose.stanceWidthPixels.value =
            stanceWidth;

        // Normalize using apparent body height
        if (pose.boundingBox.height > 1.0f) {

            pose.normalizedStanceWidth.value =
                stanceWidth /
                pose.boundingBox.height;

            pose.normalizedStanceWidth.confidence =
                min(
                    pose.stanceWidthPixels.confidence,
                    pose.confidence
                );
        }
    }

    // Calculate body center using hips
    pose.bodyCenter.confidence = min(
        joints[11].confidence,
        joints[12].confidence
    );

    if (joints[11].visible &&
        joints[12].visible) {

        pose.bodyCenter.value =
            (joints[11].position +
             joints[12].position) * 0.5f;
    }

    // Calculate torso angle relative to vertical
    pose.torsoAngle.confidence = min({
        joints[5].confidence,
        joints[6].confidence,
        joints[11].confidence,
        joints[12].confidence
    });

    if (joints[5].visible &&
        joints[6].visible &&
        joints[11].visible &&
        joints[12].visible) {

        cv::Point2f shoulderCenter =
            (joints[5].position +
             joints[6].position) * 0.5f;

        cv::Point2f hipCenter =
            (joints[11].position +
             joints[12].position) * 0.5f;

        cv::Point2f torso =
            shoulderCenter - hipCenter;

        if (cv::norm(torso) > 1.0) {

            double angle = atan2(
                abs(torso.x),
                -torso.y
            );

            pose.torsoAngle.value =
                static_cast<float>(
                    angle * 180.0 / CV_PI
                );
        }
    }

    // Estimate sideways head tilt using both eyes
    pose.headTiltAngle.confidence = min(
        joints[1].confidence,
        joints[2].confidence
    );

    if (joints[1].visible &&
        joints[2].visible) {

        cv::Point2f eyeLine =
            joints[2].position -
            joints[1].position;

        if (cv::norm(eyeLine) > 1.0) {

            double angle = atan2(
                eyeLine.y,
                eyeLine.x
            ) * 180.0 / CV_PI;

            // Normalize angle to -90 through 90
            if (angle > 90.0) {
                angle -= 180.0;
            }

            if (angle < -90.0) {
                angle += 180.0;
            }

            pose.headTiltAngle.value =
                static_cast<float>(angle);
        }
    }
}

// Process a camera frame
PoseMeasurements PoseTracker::process(
    const cv::Mat& frame
)
{
    PoseMeasurements pose;

    // Reject empty or unsupported frames
    if (frame.empty() ||
        frame.type() != CV_8UC3) {

        reset();
        return pose;
    }

    // Reset if camera resolution changes
    if (frame.size() != previousFrameSize_) {

        reset();
        previousFrameSize_ = frame.size();
    }

    // STEP 1: Calculate letterbox scaling
    const float scale = min(
        static_cast<float>(imageSize_) /
            frame.cols,

        static_cast<float>(imageSize_) /
            frame.rows
    );

    const int resizedWidth = clamp(
        cvRound(frame.cols * scale),
        1,
        imageSize_
    );

    const int resizedHeight = clamp(
        cvRound(frame.rows * scale),
        1,
        imageSize_
    );

    const float scaleX =
        static_cast<float>(resizedWidth) /
        frame.cols;

    const float scaleY =
        static_cast<float>(resizedHeight) /
        frame.rows;

    const int paddingX =
        (imageSize_ - resizedWidth) / 2;

    const int paddingY =
        (imageSize_ - resizedHeight) / 2;

    // STEP 2: Resize without stretching
    cv::Mat resized;

    cv::resize(
        frame,
        resized,
        cv::Size(
            resizedWidth,
            resizedHeight
        )
    );

    // STEP 3: Create padded model input
    cv::Mat letterboxed(
        imageSize_,
        imageSize_,
        CV_8UC3,
        cv::Scalar(114, 114, 114)
    );

    resized.copyTo(
        letterboxed(
            cv::Rect(
                paddingX,
                paddingY,
                resizedWidth,
                resizedHeight
            )
        )
    );

    // STEP 4-6: Optimized RGB normalization and HWC to CHW
    cv::Mat blob = cv::dnn::blobFromImage(
        letterboxed,
        1.0 / 255.0,
        cv::Size(imageSize_, imageSize_),
        cv::Scalar(),
        true,
        false,
        CV_32F
    );

    // STEP 7: Configure ONNX input
    vector<int64_t> inputShape = {
        1,
        3,
        imageSize_,
        imageSize_
    };

    const char* inputNames[] = {
        inputName_.c_str()
    };

    const char* outputNames[] = {
        outputName_.c_str()
    };

    // STEP 8: Create input tensor
    Ort::Value inputTensor =
        Ort::Value::CreateTensor<float>(
            memoryInfo_,
            blob.ptr<float>(),
            blob.total(),
            inputShape.data(),
            inputShape.size()
        );

    // STEP 9: Run YOLO Pose inference
    auto outputs = session_.Run(
        Ort::RunOptions{nullptr},
        inputNames,
        &inputTensor,
        1,
        outputNames,
        1
    );

    // STEP 10: Validate output tensor
    auto tensorInfo =
        outputs[0].GetTensorTypeAndShapeInfo();

    vector<int64_t> outputShape =
        tensorInfo.GetShape();

    if (outputShape.size() != 3 ||
        outputShape[0] != 1 ||
        outputShape[1] != 56 ||
        outputShape[2] <= 0 ||
        tensorInfo.GetElementType() !=
            ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT) {

        throw runtime_error(
            "Unexpected YOLO Pose output format."
        );
    }

    const int64_t numCandidates =
        outputShape[2];

    const float* predictions =
        outputs[0].GetTensorData<float>();

    // STEP 11: Collect person detections
    vector<cv::Rect2d> boxes;
    vector<float> scores;
    vector<int64_t> candidateIds;

    for (int64_t i = 0;
         i < numCandidates;
         i++) {

        float confidence =
            predictions[
                4 * numCandidates + i
            ];

        if (!isfinite(confidence) ||
            confidence < confidenceThreshold_) {

            continue;
        }

        float centerX =
            predictions[
                0 * numCandidates + i
            ];

        float centerY =
            predictions[
                1 * numCandidates + i
            ];

        float width =
            predictions[
                2 * numCandidates + i
            ];

        float height =
            predictions[
                3 * numCandidates + i
            ];

        if (!isfinite(centerX) ||
            !isfinite(centerY) ||
            !isfinite(width) ||
            !isfinite(height) ||
            width <= 0.0f ||
            height <= 0.0f) {

            continue;
        }

        // Map bounding box to original camera frame
        float x1 =
            (centerX - width / 2.0f -
             paddingX) / scaleX;

        float y1 =
            (centerY - height / 2.0f -
             paddingY) / scaleY;

        float x2 =
            (centerX + width / 2.0f -
             paddingX) / scaleX;

        float y2 =
            (centerY + height / 2.0f -
             paddingY) / scaleY;

        // Keep bounding box inside camera frame
        x1 = clamp(
            x1, 0.0f,
            static_cast<float>(frame.cols)
        );

        y1 = clamp(
            y1, 0.0f,
            static_cast<float>(frame.rows)
        );

        x2 = clamp(
            x2, 0.0f,
            static_cast<float>(frame.cols)
        );

        y2 = clamp(
            y2, 0.0f,
            static_cast<float>(frame.rows)
        );

        if (x2 <= x1 || y2 <= y1) {
            continue;
        }

        boxes.emplace_back(
            x1,
            y1,
            x2 - x1,
            y2 - y1
        );

        scores.push_back(confidence);
        candidateIds.push_back(i);
    }

    // STEP 12: Remove duplicate detections
    vector<int> keptIndices;

    cv::dnn::NMSBoxes(
        boxes,
        scores,
        confidenceThreshold_,
        nmsThreshold_,
        keptIndices
    );

    // Require exactly one player
    if (keptIndices.size() != 1) {

        reset();
        return pose;
    }

    // STEP 13: Select detected player
    int index = keptIndices[0];

    int64_t candidateId =
        candidateIds[index];

    pose.detected = true;
    pose.confidence = scores[index];

    pose.boundingBox = cv::Rect2f(
        static_cast<float>(boxes[index].x),
        static_cast<float>(boxes[index].y),
        static_cast<float>(boxes[index].width),
        static_cast<float>(boxes[index].height)
    );

    // STEP 14: Extract all 17 body keypoints
    for (int k = 0; k < 17; k++) {

        int offset = 5 + k * 3;

        float x = predictions[
            (offset + 0) * numCandidates +
            candidateId
        ];

        float y = predictions[
            (offset + 1) * numCandidates +
            candidateId
        ];

        float confidence = predictions[
            (offset + 2) * numCandidates +
            candidateId
        ];

        BodyKeypoint& joint =
            pose.keypoints[k];

        // Store confidence even when unavailable
        joint.confidence = isfinite(confidence)
            ? clamp(confidence, 0.0f, 1.0f)
            : 0.0f;

        if (!isfinite(x) ||
            !isfinite(y) ||
            joint.confidence < keypointThreshold_) {

            continue;
        }

        // Map keypoint to original camera frame
        x = (x - paddingX) / scaleX;
        y = (y - paddingY) / scaleY;

        // Reject keypoints outside camera frame
        if (x < 0 ||
            y < 0 ||
            x >= frame.cols ||
            y >= frame.rows) {

            continue;
        }

        joint.position = cv::Point2f(x, y);
        joint.visible = true;
    }

    // STEP 15: Stabilize body keypoints
    smoothKeypoints(pose);

    // STEP 16: Calculate body measurements
    calculateMeasurements(pose);

    return pose;
}

// Draw pose tracking results
void PoseTracker::draw(
    cv::Mat& frame,
    const PoseMeasurements& pose
) const
{
    if (frame.empty()) {
        return;
    }

    // Display unavailable player state
    if (!pose.detected) {

        cv::putText(
            frame,
            "Pose: unavailable - one player required",
            cv::Point(10, 25),
            cv::FONT_HERSHEY_SIMPLEX,
            0.5,
            cv::Scalar(0, 220, 255),
            1,
            cv::LINE_AA
        );

        return;
    }

    // Draw player bounding box
    cv::rectangle(
        frame,
        cv::Rect(pose.boundingBox),
        cv::Scalar(0, 255, 0),
        2
    );

    // Display person confidence
    string label =
        "Person: " +
        to_string(
            static_cast<int>(
                pose.confidence * 100
            )
        ) + "%";

    cv::putText(
        frame,
        label,
        cv::Point(
            cvRound(pose.boundingBox.x),
            max(
                20,
                cvRound(pose.boundingBox.y) - 10
            )
        ),
        cv::FONT_HERSHEY_SIMPLEX,
        0.6,
        cv::Scalar(0, 255, 0),
        2
    );

    // Draw skeleton connections
    for (const auto& connection : skeleton) {

        int a = connection.first;
        int b = connection.second;

        if (pose.keypoints[a].visible &&
            pose.keypoints[b].visible) {

            cv::line(
                frame,
                pose.keypoints[a].position,
                pose.keypoints[b].position,
                cv::Scalar(255, 0, 0),
                2,
                cv::LINE_AA
            );
        }
    }

    // Draw visible body keypoints
    for (const auto& joint : pose.keypoints) {

        if (joint.visible) {

            cv::circle(
                frame,
                joint.position,
                5,
                cv::Scalar(0, 0, 255),
                -1
            );
        }
    }

    // Display left knee angle
    if (pose.leftKneeAngle.available()) {

        cv::Point position =
            cv::Point(pose.keypoints[13].position) +
            cv::Point(10, -10);

        cv::putText(
            frame,
            "Left: " +
            to_string(
                static_cast<int>(
                    pose.leftKneeAngle.value.value()
                )
            ) + " deg",
            position,
            cv::FONT_HERSHEY_SIMPLEX,
            0.6,
            cv::Scalar(0, 255, 255),
            2
        );
    }

    // Display right knee angle
    if (pose.rightKneeAngle.available()) {

        cv::Point position =
            cv::Point(pose.keypoints[14].position) +
            cv::Point(10, -10);

        cv::putText(
            frame,
            "Right: " +
            to_string(
                static_cast<int>(
                    pose.rightKneeAngle.value.value()
                )
            ) + " deg",
            position,
            cv::FONT_HERSHEY_SIMPLEX,
            0.6,
            cv::Scalar(0, 255, 255),
            2
        );
    }

    // Display unavailable knee measurements
    if (!pose.leftKneeAngle.available() ||
        !pose.rightKneeAngle.available()) {

        cv::putText(
            frame,
            "Knee measurement partially unavailable",
            cv::Point(10, 25),
            cv::FONT_HERSHEY_SIMPLEX,
            0.5,
            cv::Scalar(0, 220, 255),
            1,
            cv::LINE_AA
        );
    }
}

// Estimate downward orientation using facial landmarks
Measurement<float> PoseTracker::calculateHeadPitchRatio(
    const PoseMeasurements& pose
) const
{
    Measurement<float> result;

    const auto& j = pose.keypoints;

    if (!pose.detected) {
        return result;
    }

    float confidence = 1.0f;

    // Require reliable nose, eyes and ears
    for (int i = 0; i < 5; ++i) {

        if (!j[i].visible ||
            !std::isfinite(j[i].confidence) ||
            j[i].confidence < 0.60f ||
            !std::isfinite(j[i].position.x) ||
            !std::isfinite(j[i].position.y)) {

            return result;
        }

        confidence = std::min(
            confidence,
            j[i].confidence
        );
    }

    // Calculate facial reference points
    const auto eyes =
        (j[1].position + j[2].position) * 0.5f;

    const auto ears =
        (j[3].position + j[4].position) * 0.5f;

    auto axis =
        j[2].position - j[1].position;

    const float width =
        static_cast<float>(
            cv::norm(axis)
        );

    const float earWidth =
        static_cast<float>(
            cv::norm(
                j[4].position - j[3].position
            )
        );

    // Reject faces that are too small
    if (width < 8.0f ||
        earWidth < 12.0f) {

        return result;
    }

    // Normalize facial orientation
    axis *= 1.0f / width;

    if (axis.x < 0) {
        axis *= -1.0f;
    }

    // Reject excessive sideways tilt or rotation
    if (std::abs(axis.x) < 0.85f ||
        std::abs(
            (j[0].position - eyes).dot(axis)
        ) > 0.35f * width) {

        return result;
    }

    // Calculate downward facial direction
    const cv::Point2f down(
        -axis.y,
        axis.x
    );

    // Normalize nose displacement using ear width
    result.value =
        (j[0].position - ears).dot(down) /
        earWidth;

    result.confidence = confidence;

    return result;
}
