

'use strict';

const { nowSecs } = require('./_shared');

function handleLoginGetSplash(reqObj, ctx) {
  const t = nowSecs();
  const baseDomain = (process.env.BASE_DOMAIN || 'zyron.site').trim();
  const cdnHost = (process.env.CDN_DOMAIN || `cdn.${baseDomain}`).trim();
  const cdnBase = (process.env.PUBLIC_CDN_URL || `https://${cdnHost}`).replace(/\/+$/, '');
  const siteUrl = (process.env.HUB_DOMAIN ? `https://${process.env.HUB_DOMAIN}/` : `https://${baseDomain}/`);
  ctx.logger.info('[ported_6] LoginGetSplash');
  return {
    accouncement_res: {
      announcements: [
        {
          language: 'en-US',
          order_in_this_language: 1,
          title: 'PROJECT KYZE',
          image_url: `${cdnBase}/assets/branding/banner-main.png`,
          fb_page_id: '',
          image_url_for_lobby: `${cdnBase}/assets/branding/banner-secondary.png`,
          link_url: siteUrl,
          desc: `Welcome to PROJECT KYZE Free Fire Dedicated Server!\n\nOfficial Website: ${siteUrl}\nEnjoy the game!`,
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
          image_url: `${cdnBase}/assets/branding/banner-main.png`,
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
    activity_info_res: {
      activitys: [
        { id: 1, data: 100, state: 1 },
        { id: 2, data: 200, state: 2 },
        { id: 3, data: 300, state: 3 }
      ]
    }
  };
}

module.exports = {
  endpoint: 'LoginGetSplash',
  reqType: 'CSAnnouncementReq',
  resType: 'LoginSplashRes',
  handler: handleLoginGetSplash
};