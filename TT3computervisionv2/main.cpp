
#include <iostream>
#include <exception>

#include <opencv2/opencv.hpp>

#include "vision_engine.hpp"

using namespace std;

int main()
{
    try {

        // Initialize computer vision engine
        VisionEngine visionEngine(
            "models/yolov8n-pose.onnx",
            "models/hockey-puck.onnx"
        );

        // Verify puck model availability
        if (visionEngine.puckModelAvailable()) {

            cout << "Puck tracking enabled."
                 << endl;

        } else {

            cout << "Puck tracking unavailable."
                 << endl;
        }

        // Open default camera
        cv::VideoCapture camera(
            0,
            cv::CAP_ANY
        );

        if (!camera.isOpened()) {

            cerr << "Could not open webcam!"
                 << endl;

            return 1;
        }

        // Request camera resolution
        camera.set(
            cv::CAP_PROP_FRAME_WIDTH,
            1280
        );

        camera.set(
            cv::CAP_PROP_FRAME_HEIGHT,
            720
        );

        cout << "Camera resolution: "
             << camera.get(cv::CAP_PROP_FRAME_WIDTH)
             << " x "
             << camera.get(cv::CAP_PROP_FRAME_HEIGHT)
             << endl;

        cout << "TripleThr3at tracking started!"
             << endl;

        cout << "Stand upright for calibration."
             << endl;

        cout << "Press R to reset tracking."
             << endl;

        cout << "Press Q to quit."
             << endl;

        // Create resizable camera window
        cv::namedWindow(
            "TripleThr3at - Live Training",
            cv::WINDOW_NORMAL |
            cv::WINDOW_KEEPRATIO
        );

        // Process camera frames continuously
        while (true) {

            cv::Mat frame;

            if (!camera.read(frame) ||
                frame.empty()) {

                cerr << "Could not capture frame!"
                     << endl;

                break;
            }

            // Verify camera frame format
            if (frame.type() != CV_8UC3) {

                cerr << "Unsupported camera frame format."
                     << endl;

                visionEngine.reset();

                break;
            }

            // Process original camera frame
            visionEngine.processFrame(frame);

            // Draw all computer vision overlays
            visionEngine.draw(frame);

            // Display live camera feed
            cv::imshow(
                "TripleThr3at - Live Training",
                frame
            );

            // Read keyboard input
            int key = cv::waitKey(1) & 0xFF;

            // Reset all tracking and calibration
            if (key == 'r' || key == 'R') {

                visionEngine.reset();

                cout << "Tracking and calibration reset."
                     << endl;
            }

            // Exit application
            if (key == 'q' ||
                key == 'Q' ||
                key == 27) {

                break;
            }
        }

        // Release camera resources
        camera.release();

        cv::destroyAllWindows();

    } catch (const exception& e) {

        cerr << "Application error: "
             << e.what()
             << endl;

        return 1;
    }

    return 0;
}
