// Every window-storage key of the app in one place, so no two features share a key by accident.
// The values name saved data: never rename them.
export const STORAGE_KEYS = {
  progress: 'osrs-put:progress',
  profiles: 'osrs-put:profiles',
  ledger: 'osrs-put:ledger',
  cleanup: 'osrs-put:cleanup',
  fundingPlan: 'osrs-put:funding-plan',
  fundingRates: 'osrs-put:funding-rates',
  prep: 'osrs-put:prep',
  moneyFilters: 'osrs-put:money-filters',
  welcomeDone: 'osrs-put:welcome-done',
  wikiPinned: 'osrs-put:wiki-pinned',
  settingsTab: 'osrs-put-settings-tab',
  shoppingScope: 'osrs-put:shopping-scope',
  locationCache: 'osrs-put:location-cache',
  runeliteBridge: 'osrs-put:runelite-bridge',
  runeliteAutolaunch: 'osrs-put:runelite-autolaunch',
  branchChoice: 'osrs-put:branch-choice',
  shoppingPlan: 'osrs-put:shopping-plan',
  moves: 'osrs-put:moves',
  lastGear: 'osrs-put:last-gear',
  activeStep: 'osrs-put:active-step',
  recoveryDismissed: 'osrs-put:recovery-dismissed',
  modeKept: 'osrs-put:mode-kept',
  skillTrack: 'osrs-put:skill-track',
  planningIntent: 'osrs-put:planning-intent',
  bankSessions: 'osrs-put:bank-sessions',
  debugTransport: 'osrs-put:debug-transport',
  debugFetch: 'osrs-put:debug-fetch',
} as const;

/** Keys older versions saved and the app clears at start: the XP/Balanced/Money switch (gone in 2.135.0, always Balanced). */
export const RETIRED_STORAGE_KEYS = ['osrs-put:features'] as const;
