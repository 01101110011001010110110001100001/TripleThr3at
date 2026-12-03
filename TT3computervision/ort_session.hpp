#pragma once

#include <onnxruntime/onnxruntime_cxx_api.h>

#include <cstdlib>
#include <cstring>
#include <iostream>
#include <string>

// Create an ONNX Runtime session, on Apple's CoreML (Neural Engine / GPU)
// when this ONNX Runtime has it, else on the CPU.
//
// TT3_COREML=0 turns CoreML off. If CoreML can't take the model, the session
// is created again on the CPU, so a model always loads. `configure` applies
// the caller's own options (threads, graph optimisation) to either attempt.
template <typename Configure>
Ort::Session createOrtSession(
    Ort::Env& env,
    const ORTCHAR_T* modelPath,
    Ort::SessionOptions& options,
    Configure configure,
    const char* label
)
{
    configure(options);

#ifdef __APPLE__
    const char* setting = std::getenv("TT3_COREML");
    const bool coreml = !setting || std::strcmp(setting, "0") != 0;

    if (coreml) {
        try {
            Ort::SessionOptions accelerated;

            configure(accelerated);

            accelerated.AppendExecutionProvider(
                "CoreML",
                {
                    {"ModelFormat", "MLProgram"},
                    {"MLComputeUnits", "ALL"}
                }
            );

            Ort::Session session(env, modelPath, accelerated);

            std::cout << label << ": CoreML acceleration on." << std::endl;

            options = std::move(accelerated);

            return session;

        } catch (const Ort::Exception& error) {
            std::cout << label << ": CoreML unavailable ("
                      << error.what() << "), using the CPU." << std::endl;
        }
    }
#endif

    return Ort::Session(env, modelPath, options);
}
