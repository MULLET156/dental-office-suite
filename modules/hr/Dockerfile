# HR module for the office server (TrueNAS SCALE / Docker).
# Published as ghcr.io/mullet156/dental-office-suite/hr (:<version> and :latest).
#
# It runs scripts/runner.js, which starts HR with the settings in /config (and, in the
# one-file install, /config/shared/module.env from the Dashboard) and, once a day, installs newer
# regular releases from GitHub (checked, with automatic rollback). It also follows the Dashboard's
# update.json and writes version.json (/config/shared). Set AUTO_UPDATE=off to stay on the version
# in the image. Forms and signatures live in /config/data.
# The official image, pulled from AWS's public mirror of Docker's official images: GitHub's shared
# runners hit Docker Hub's sign-in limits (429, 2026-12-16), which stopped every release (#394).
FROM public.ecr.aws/docker/library/node:22-alpine
LABEL org.opencontainers.image.source="https://github.com/MULLET156/dental-office-suite" \
      org.opencontainers.image.description="TDC Office module: HR (built-ins only, self-updating)"
WORKDIR /app
COPY package.json server.js ./
COPY lib ./lib
COPY public ./public
# The sign-up page runs from this same image in its own container: node signup/server.js (#580).
COPY signup ./signup
COPY scripts/runner.js scripts/init.js ./scripts/
# AUTO_UPDATE is left unset so the Dashboard's update.json decides (CONTRACT §10).
ENV NODE_ENV=production UPDATE_HOUR=3 PORT=3111
# The TrueNAS "apps" user, the same as the gateway.
USER 568:568
EXPOSE 3111
HEALTHCHECK --interval=60s --timeout=5s --start-period=30s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3111)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "scripts/runner.js", "/config"]
