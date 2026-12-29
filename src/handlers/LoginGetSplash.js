

'use strict';

const { nowSecs } = require('./_shared');
const events = require('../events');
const { getRepo } = require('../db/repo');

// LoginGet* endpoints skip authentication, so the account is looked up here when a token is sent.
async function missionProgress(ctx) {
  const header = (ctx.req && ctx.req.headers && ctx.req.headers.authorization) || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const account = token ? await getRepo().getByToken(token) : null;
  ctx.logger.info(`[events] LoginGetSplash mission progress for uid=${account ? account.uid : 'unknown'}`);
  return account ? events.activityInfos(account) : [];
}

async function handleLoginGetSplash(reqObj, ctx) {
  const t = nowSecs();
  ctx.logger.info('[ported_6] LoginGetSplash');
  return {
    accouncement_res: {
      announcements: [
        {
          language: 'en-US',
          order_in_this_language: 1,
          title: 'PROJECT KYZE',
          image_url: 'https://cdn.zyron.site/assets/branding/banner-main.png',
          fb_page_id: '',
          image_url_for_lobby: 'https://cdn.zyron.site/assets/branding/banner-secondary.png',
          link_url: 'https://zyron.site/',
          desc: 'Welcome to PROJECT KYZE Free Fire Dedicated Server!\n\nOfficial Website: https://zyron.site/\nEnjoy the game!',
          start_time: t - 86400 * 30,
          end_time: t + 86400 * 30,
          region: process.env.SERVER_REGION || 'ME',
          id: 0,
          use_embedded_browser: true
        }
      ]
    },
    splash_res: {
      splashBanners: [
        {
          region: process.env.SERVER_REGION || 'ME',
          language: process.env.SERVER_LANGUAGE || 'en-US',
          id: 1,
          name: 'BANNER 1',
          sort_id: 1,
          start_time: t - 86400 * 30,
          end_time: t + 86400 * 30,
          image_url: 'https://cdn.zyron.site/assets/branding/banner-main.png',
          gos_pos: 1,
          gos_url: '',
          use_embedded_browser: false,
          sub_go_pos: '',
          video_url: '',
          bg_img_url: '',
          type: 0,
          platform: 0,
          weight: 1,
          country_code: process.env.SERVER_REGION || 'ME',
          using_version: 0,
          active_phone_quality: 0,
          id_last_num: ''
        }
      ]
    },
    activity_info_res: { activitys: await missionProgress(ctx) }
  };
}

module.exports = {
  endpoint: 'LoginGetSplash',
  reqType: 'CSAnnouncementReq',
  resType: 'LoginSplashRes',
  handler: handleLoginGetSplash
};