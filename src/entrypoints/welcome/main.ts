import '@/styles/tokens.css';
import '@/platforms/codeforces/themes/site-tokens.css';
import '@/platforms/codeforces/themes/palette-themes.generated.css';
import '@/platforms/codeforces/themes/color-roles.generated.css';
import './style.css';

import { startWelcome } from './page';

void startWelcome(() => {
  location.assign('https://codeforces.com/');
});
