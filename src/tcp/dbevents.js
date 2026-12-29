'use strict';

// The web site (auth services) shares the database but not Redis. When it changes a player it sends
// NOTIFY player_updated '<account id>'; this passes the news on to every game service.

const { Client } = require('pg');
const logger = require('../logger');
const { playerChanged } = require('../bus/instance');

const RETRY_MS = 3000;

function listen(connectionString) {
  if (!connectionString) return;
  const client = new Client({ connectionString, keepAlive: true });
  let done = false;
  const retry = (why) => {
    if (done) return;
    done = true;
    logger.warn(`[dbevents] connection lost (${why}), trying again`);
    client.end().catch(() => {});
    setTimeout(() => listen(connectionString), RETRY_MS).unref();
  };
  client.on('error', (e) => retry(e.message));
  client.on('end', () => retry('closed'));
  client.on('notification', (n) => {
    const uid = Number(n.payload);
    if (Number.isSafeInteger(uid) && uid > 0) playerChanged(uid);
  });
  client.connect()
    .then(() => client.query('LISTEN player_updated'))
    .then(() => logger.info('[dbevents] listening for changes from the web site'))
    .catch((e) => retry(e.message));
}

module.exports = { listen };
