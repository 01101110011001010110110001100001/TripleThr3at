
#include <iostream>
#include <vector>
#include <opencv2/opencv.hpp>
#include <onnxruntime/onnxruntime_cxx_api.h>

using namespace std;

int main() {
    try {
        // STEP 1: Start ONNX Runtime
        Ort::Env env(ORT_LOGGING_LEVEL_WARNING, "TripleThr3at");
        Ort::SessionOptions options;

        // STEP 2: Load the pretrained YOLO Pose model
        Ort::Session session(env, "models/yolov8n-pose.onnx", options);

        // STEP 3: Open the webcam
        cv::VideoCapture camera(0, cv::CAP_AVFOUNDATION);

        if (!camera.isOpened()) {
            cerr << "Could not open webcam!" << endl;
            return 1;
        }

        // STEP 4: Capture one image
        cv::Mat frame;
        camera >> frame;

        if (frame.empty()) {
            cerr << "Could not capture image!" << endl;
            return 1;
        }

        cout << "Webcam image captured!" << endl;

        // STEP 5: Resize image to 640 x 640
        cv::Mat resized;
        cv::resize(frame, resized, cv::Size(640, 640));

        // STEP 6: Convert BGR to RGB
        cv::Mat rgb;
        cv::cvtColor(resized, rgb, cv::COLOR_BGR2RGB);

        // STEP 7: Convert pixels to floating-point values (0 to 1)
        rgb.convertTo(rgb, CV_32F, 1.0 / 255.0);

        // STEP 8: Arrange pixels in the order YOLO expects:
        // All red pixels, then green pixels, then blue pixels
        vector<float> inputData(1 * 3 * 640 * 640);

        for (int y = 0; y < 640; y++) {
            for (int x = 0; x < 640; x++) {
                cv::Vec3f pixel = rgb.at<cv::Vec3f>(y, x);

                for (int c = 0; c < 3; c++) {
                    inputData[c * 640 * 640 + y * 640 + x] = pixel[c];
                }
            }
        }

        // STEP 9: Create an ONNX input tensor
        vector<int64_t> inputShape = {1, 3, 640, 640};

        Ort::MemoryInfo memoryInfo = Ort::MemoryInfo::CreateCpu(
            OrtArenaAllocator, OrtMemTypeDefault
        );

        Ort::Value inputTensor = Ort::Value::CreateTensor<float>(
            memoryInfo,
            inputData.data(),
            inputData.size(),
            inputShape.data(),
            inputShape.size()
        );

        // STEP 10: Get the model's input and output names
        Ort::AllocatorWithDefaultOptions allocator;

        auto inputName = session.GetInputNameAllocated(0, allocator);
        auto outputName = session.GetOutputNameAllocated(0, allocator);

        const char* inputNames[] = {inputName.get()};
        const char* outputNames[] = {outputName.get()};

        // STEP 11: Run the image through YOLO Pose
        auto outputs = session.Run(
            Ort::RunOptions{nullptr},
            inputNames,
            &inputTensor,
            1,
            outputNames,
            1
        );

        cout << "SUCCESS! YOLO Pose analyzed the webcam image!" << endl;

        // STEP 12: Print the output shape
        auto outputShape = outputs[0]
            .GetTensorTypeAndShapeInfo()
            .GetShape();

        cout << "Output shape: ";

        for (int64_t dimension : outputShape) {
            cout << dimension << " ";
        }

        cout << endl;

        camera.release();

    } catch (const Ort::Exception& e) {
        cerr << "ONNX Runtime error: " << e.what() << endl;
        return 1;
    } catch (const cv::Exception& e) {
        cerr << "OpenCV error: " << e.what() << endl;
        return 1;
    }

    return 0;
}
