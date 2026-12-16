# Dental Office Suite speech service (Docker / TrueNAS). Published as
# ghcr.io/mullet156/dental-office-suite/speech. CONTRACT §1 `speech`, §10.
#
# The office mic's speech to text for Treatment Planner and Smart Notes, on 127.0.0.1:3110.
# Runs runner.js, which starts the service and keeps it up to date from this repo's
# releases (tags speech-v<version>), checked, with automatic rollback.
#
# Mounts (tdc-office.yaml does this):
#   ${TDC_DATA}/speech                  -> /config         data/ (models/, settings.json), code/
#   ${TDC_DATA}/module-settings/speech  -> /config/shared  update.json / version.json (Dashboard → Settings → Updates)
#
# whisper.cpp's whisper-server, built for older processors (AVX only, no AVX2/FMA/F16C) so it
# runs on the office TrueNAS's 2012 Xeon. No GPU needed. Audio and text are never stored or logged.
# The official image, pulled from AWS's public mirror of Docker's official images: GitHub's shared
# runners hit Docker Hub's sign-in limits (429, 2026-12-16), which stopped every release (#394).
FROM public.ecr.aws/docker/library/alpine:3.21 AS whisper
ARG WHISPER_VERSION=v1.9.6
RUN apk add --no-cache build-base cmake git \
 && git clone --depth 1 --branch "$WHISPER_VERSION" https://github.com/ggml-org/whisper.cpp /src \
 && cmake -S /src -B /build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
      -DGGML_NATIVE=OFF -DGGML_AVX=ON -DGGML_AVX2=OFF -DGGML_BMI2=OFF -DGGML_FMA=OFF -DGGML_F16C=OFF \
      -DGGML_OPENMP=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_SDL2=OFF -DWHISPER_CURL=OFF \
 && cmake --build /build -j"$(nproc)" --target whisper-server \
 && cp /build/bin/whisper-server /whisper-server

FROM public.ecr.aws/docker/library/node:22-alpine
LABEL org.opencontainers.image.source="https://github.com/MULLET156/dental-office-suite" \
      org.opencontainers.image.description="Dental Office Suite speech service (whisper.cpp, built-ins only, self-updating)"
RUN apk add --no-cache libstdc++
COPY --from=whisper /whisper-server /usr/local/bin/whisper-server
# whisper.cpp's public 11-second sample (MIT), for Settings → Office mic → Test.
COPY --from=whisper /src/samples/jfk.wav /usr/local/share/whisper/sample.wav
WORKDIR /app
COPY package.json server.js runner.js ./
COPY lib ./lib
COPY scripts ./scripts
ENV NODE_ENV=production TDC_CONFIG_DIR=/config HOST=127.0.0.1 PORT=3110 UPDATE_HOUR=3
USER 568:568
EXPOSE 3110
HEALTHCHECK --interval=60s --timeout=5s --start-period=30s CMD node scripts/healthcheck.js
CMD ["node", "runner.js", "/config"]
