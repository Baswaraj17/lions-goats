import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { ApiService } from './api.service';
import { GameService } from './game.service';
import { AdminPage } from './pages/admin.page';
import { HomePage } from './pages/home.page';
import { LoginPage } from './pages/login.page';
import { OnlinePage } from './pages/online.page';
import { PlayPage } from './pages/play.page';
import { RulesPage } from './pages/rules.page';
import { SetupPage } from './pages/setup.page';

/** Pages after login need either an account/guest or the "continue without saving" choice. */
const authGuard: CanActivateFn = () => {
  const api = inject(ApiService);
  return api.user() || api.skipped() ? true : inject(Router).parseUrl('/login');
};

/** Online play needs a real identity (account or guest), not just "continue without saving". */
const accountGuard: CanActivateFn = () => (inject(ApiService).user() ? true : inject(Router).parseUrl('/login'));

export const routes: Routes = [
  { path: 'login', component: LoginPage },
  { path: 'rules', component: RulesPage },
  { path: 'home', component: HomePage, canActivate: [authGuard] },
  { path: 'setup', component: SetupPage, canActivate: [authGuard] },
  { path: 'online', component: OnlinePage, canActivate: [accountGuard] },
  { path: 'admin', component: AdminPage, canActivate: [accountGuard] },
  { path: 'play', component: PlayPage, canActivate: [authGuard], canDeactivate: [() => inject(GameService).confirmLeave()] },
  { path: '**', redirectTo: 'home' },
];
