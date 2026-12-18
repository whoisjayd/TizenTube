import { configRead, configWrite } from '../config.js';
import { showToast } from '../ui/ytUI.js';
import { t } from '../translations/t.js';
import { APP_VERSION } from '../translations/i18n.js';
import { newerVersion, isDue, REMOTE_PACKAGE_URL } from '../utils/versionDrift.js';

// Once every 12 hours, a few seconds after start: is the repository ahead of the build this TV is running?
// raw.githubusercontent.com is cached for minutes, not hours, so it shows what jsDelivr has not served yet.
setTimeout(() => {
    try {
        if (!configRead('enableVersionCheck') || APP_VERSION === 'dev') return;
        const now = Date.now();
        if (!isDue(configRead('lastVersionCheck'), now)) return;
        configWrite('lastVersionCheck', now);
        fetch(REMOTE_PACKAGE_URL, { cache: 'no-cache' })
            .then((response) => (response.ok ? response.json() : null))
            .then((pkg) => {
                const latest = pkg && newerVersion(APP_VERSION, pkg.version);
                if (latest) showToast('tube', t('toasts.staleBuild', { current: APP_VERSION, latest }));
            })
            .catch(() => {});
    } catch (err) {
        console.warn('Version check skipped:', err);
    }
}, 9000);
