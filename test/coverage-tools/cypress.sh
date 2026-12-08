#!/bin/bash
#code coverage of the Cypress E2E tests (coverage-tools/README.md)
#run in test/: npm run test:e2e:coverage [-- <options for cypress run, e.g. --spec ...>]
cd "$(dirname "$0")/.." || exit 1
COMPOSE="docker compose -f compose.yml -f compose.coverage.yml"
rm -fr coverage-output
${COMPOSE} up -d --build wheel_release_test_server wheel_release_test || exit 1
npx wait-on http://localhost:8089 --timeout 600000 || exit 1
npx cypress run --browser chrome --config requestTimeout=300000,defaultCommandTimeout=300000,retries=1 --env USE_MOCK=false,COVERAGE=true "$@"
status=$?
#ask the server to write its coverage (coverage-tools/flushOnSignal.cjs)
docker exec wheel sh -c 'kill -USR2 $(cat /wheel-coverage/server/wheel.pid)'
sleep 5
${COMPOSE} stop wheel_release_test
mkdir -p coverage-output/server
docker cp wheel:/wheel-coverage/server/. coverage-output/server/
${COMPOSE} down
node coverage-tools/report.js coverage-output
exit ${status}
