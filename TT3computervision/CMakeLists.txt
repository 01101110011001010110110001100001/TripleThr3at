
cmake_minimum_required(VERSION 3.18)

if(POLICY CMP0144)
    cmake_policy(SET CMP0144 NEW)
endif()

# Project configuration
project(TripleThr3at VERSION 1.0 LANGUAGES CXX)

# C++20 configuration
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

# Generate compilation database
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)

# Default build configuration
if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
    set(CMAKE_BUILD_TYPE Release CACHE STRING "Build type" FORCE)
endif()

# Locate Homebrew dependencies
if(APPLE)

    find_program(
        BREW_EXECUTABLE
        NAMES brew
        HINTS /opt/homebrew/bin /usr/local/bin
    )

    if(BREW_EXECUTABLE)

        execute_process(
            COMMAND "${BREW_EXECUTABLE}" --prefix opencv
            OUTPUT_VARIABLE OPENCV_ROOT
            OUTPUT_STRIP_TRAILING_WHITESPACE
            RESULT_VARIABLE OPENCV_RESULT
        )

        if(OPENCV_RESULT EQUAL 0)
            list(APPEND CMAKE_PREFIX_PATH "${OPENCV_ROOT}")
        endif()

        execute_process(
            COMMAND "${BREW_EXECUTABLE}" --prefix onnxruntime
            OUTPUT_VARIABLE ONNXRUNTIME_ROOT
            OUTPUT_STRIP_TRAILING_WHITESPACE
            RESULT_VARIABLE ONNXRUNTIME_RESULT
        )

        if(ONNXRUNTIME_RESULT EQUAL 0)
            list(APPEND CMAKE_PREFIX_PATH "${ONNXRUNTIME_ROOT}")
        endif()

    endif()

endif()

# Find OpenCV dependencies
find_package(
    OpenCV REQUIRED
    COMPONENTS
        core
        imgproc
        imgcodecs
        videoio
        highgui
        dnn
        video
)

# OpenCV 5 moved the contour and polygon functions into its geometry module.
if(OpenCV_VERSION VERSION_GREATER_EQUAL 5)
    find_package(OpenCV REQUIRED COMPONENTS core imgproc imgcodecs videoio highgui dnn video geometry)
endif()

# Find ONNX Runtime headers
find_path(
    ONNXRUNTIME_INCLUDE_DIR
    NAMES onnxruntime/onnxruntime_cxx_api.h
    HINTS "${ONNXRUNTIME_ROOT}/include"
)

# Find ONNX Runtime library
find_library(
    ONNXRUNTIME_LIBRARY
    NAMES onnxruntime
    HINTS "${ONNXRUNTIME_ROOT}/lib"
)

# Verify ONNX Runtime dependencies
if(NOT ONNXRUNTIME_INCLUDE_DIR)
    message(FATAL_ERROR "ONNX Runtime headers not found.")
endif()

if(NOT ONNXRUNTIME_LIBRARY)
    message(FATAL_ERROR "ONNX Runtime library not found.")
endif()

# Reusable computer vision library
add_library(vision_core STATIC
    pose_tracking.cpp
    training_zone.cpp
    calibration.cpp
    puck_tracking.cpp
    vision_engine.cpp
)

# Support linking into Python extension
set_target_properties(
    vision_core PROPERTIES
    POSITION_INDEPENDENT_CODE ON
)

# Include directories
target_include_directories(
    vision_core PUBLIC
    "${CMAKE_CURRENT_SOURCE_DIR}"
    "${ONNXRUNTIME_INCLUDE_DIR}"
    ${OpenCV_INCLUDE_DIRS}
)

# Link computer vision dependencies
target_link_libraries(
    vision_core PUBLIC
    ${OpenCV_LIBS}
    "${ONNXRUNTIME_LIBRARY}"
)

# Main application
add_executable(pose_tracking main.cpp)

# Connect application to vision library
target_link_libraries(
    pose_tracking PRIVATE
    vision_core
)

# Configure ONNX Runtime library path
get_filename_component(
    ONNXRUNTIME_LIBRARY_DIR
    "${ONNXRUNTIME_LIBRARY}"
    DIRECTORY
)

set_target_properties(
    pose_tracking PROPERTIES
    BUILD_RPATH "${ONNXRUNTIME_LIBRARY_DIR}"
)

# Python integration
option(
    BUILD_PYTHON_BINDINGS
    "Build TripleThr3at Python module"
    ON
)

if(BUILD_PYTHON_BINDINGS)

    # Use modern Python discovery
    set(PYBIND11_FINDPYTHON ON)
    set(Python_FIND_VIRTUALENV FIRST)
    set(Python_FIND_STRATEGY LOCATION)

    find_package(
        Python 3.10 REQUIRED
        COMPONENTS
            Interpreter
            Development.Module
    )

    # Locate pybind11 in the selected Python environment
    execute_process(
        COMMAND "${Python_EXECUTABLE}" -m pybind11 --cmakedir
        OUTPUT_VARIABLE PYBIND11_CMAKE_DIR
        OUTPUT_STRIP_TRAILING_WHITESPACE
        RESULT_VARIABLE PYBIND11_RESULT
    )

    if(NOT PYBIND11_RESULT EQUAL 0)
        message(FATAL_ERROR
            "pybind11 not found. Run: "
            "${Python_EXECUTABLE} -m pip install pybind11 numpy"
        )
    endif()

    # Load pybind11 CMake configuration
    find_package(
        pybind11 CONFIG REQUIRED
        PATHS "${PYBIND11_CMAKE_DIR}"
        NO_DEFAULT_PATH
    )

    # Create importable Python module
    pybind11_add_module(
        triplethr3at_cv
        MODULE
        python_bindings.cpp
    )

    # Python and pybind11 header directories
    target_include_directories(
        triplethr3at_cv PRIVATE
        ${Python_INCLUDE_DIRS}
        ${pybind11_INCLUDE_DIRS}
    )

    # Link existing computer vision library
    target_link_libraries(
        triplethr3at_cv PRIVATE
        vision_core
    )

    # Configure Python module output
    set_target_properties(
        triplethr3at_cv PROPERTIES
        LIBRARY_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/python"
        BUILD_RPATH "${ONNXRUNTIME_LIBRARY_DIR}"
    )

    message(STATUS "----------------------------------------")
    message(STATUS "Python bindings: Enabled")
    message(STATUS "Python executable: ${Python_EXECUTABLE}")
    message(STATUS "Python version: ${Python_VERSION}")
    message(STATUS "Python includes: ${Python_INCLUDE_DIRS}")
    message(STATUS "pybind11 version: ${pybind11_VERSION}")
    message(STATUS "pybind11 includes: ${pybind11_INCLUDE_DIRS}")
    message(STATUS "Python module: triplethr3at_cv")
    message(STATUS "----------------------------------------")

else()

    message(STATUS "Python bindings: Disabled")

endif()

# Display configuration information
message(STATUS "----------------------------------------")
message(STATUS "TripleThr3at Computer Vision")
message(STATUS "C++ Standard: ${CMAKE_CXX_STANDARD}")
message(STATUS "Build Type: ${CMAKE_BUILD_TYPE}")
message(STATUS "Architecture: ${CMAKE_SYSTEM_PROCESSOR}")
message(STATUS "OpenCV Version: ${OpenCV_VERSION}")
message(STATUS "ONNX Runtime Include: ${ONNXRUNTIME_INCLUDE_DIR}")
message(STATUS "ONNX Runtime Library: ${ONNXRUNTIME_LIBRARY}")
message(STATUS "Kalman Filter: Enabled")
message(STATUS "----------------------------------------")
