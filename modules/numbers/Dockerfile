# Practice Numbers for the office server (TrueNAS SCALE / Docker).
# Published as ghcr.io/mullet156/dental-office-suite/numbers (:<version> and :latest; also still as ghcr.io/mullet156/tdc-practice-numbers).
#
# It runs scripts/runner.js, which starts Practice Numbers and, once a day, installs
# newer regular releases from GitHub (checked, with automatic rollback).
# Settings: environment variables in the YAML, plus /config/shared/module.env from the
# Dashboard (MODULE_SECRET, GATEWAY_KEY; CONTRACT §8). Updates can also be driven from
# the Dashboard through /config/shared/update.json (CONTRACT §10). AUTO_UPDATE=off or
# UPDATE_PIN=x.y.z in the YAML win over the Dashboard.
#
#   docker run -d --name numbers --network host --restart unless-stopped \\
#     -v /srv/dental-office-suite/numbers:/config -v /srv/dental-office-suite/module-settings/numbers:/config/shared \\
#     ghcr.io/mullet156/dental-office-suite/numbers
#
# See docs/truenas.md. Same pattern as the gateway and the Daysheet.
# The official image, pulled from AWS's public mirror of Docker's official images: GitHub's shared
# runners hit Docker Hub's sign-in limits (429, 2026-12-16), which stopped every release (#394).
FROM public.ecr.aws/docker/library/node:22-alpine
LABEL org.opencontainers.image.source="https://github.com/MULLET156/dental-office-suite" \
      org.opencontainers.image.description="TDC Office module: Practice Numbers (read only, built-ins only, self-updating)"
WORKDIR /app
COPY package.json server.js ./
COPY lib ./lib
COPY public ./public
COPY vendor ./vendor
COPY scripts/runner.js scripts/init.js ./scripts/
# No AUTO_UPDATE here: when the YAML doesn't set it, the Dashboard's update.json decides (default on).
ENV NODE_ENV=production UPDATE_HOUR=3 PORT=3104 TDC_CONFIG=/config
# The TrueNAS "apps" user, the same as the gateway and the other modules.
USER 568:568
EXPOSE 3104
HEALTHCHECK --interval=60s --timeout=5s --start-period=30s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3104)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "scripts/runner.js", "/config"]
