'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { useLocalStorage } from '@/hooks/use-local-storage';
import { AIProvider } from '@/ai/client-dispatcher';
import { useUser } from '@/lib/auth-context';
import { getSupabaseClient, getUserImageSettings, saveUserProvider } from '@/lib/supabase-db';
import { checkPollenBalanceAction } from '@/app/actions';

export interface AIConfig {
    provider: AIProvider;
    apiKey: string;
    pollinationsApiKey: string;
    openrouterApiKey: string;
    nvidiaApiKey: string;
    freellmapiApiKey: string;
    freellmapiBaseUrl: string;
    temperature: number;
    topP: number;
    textModel?: string;
    imageModel?: string;
    pollinationsModel?: string; // Legacy
    pollenBalance?: number | null;
    manualProvider?: AIProvider; // Set when user explicitly chooses a provider via the UI
}

interface AIConfigContextType {
    config: AIConfig;
    updateConfig: (updates: Partial<AIConfig>, persistProvider?: boolean) => void;
    resetConfig: () => void;
    pollenBalance: number | null;
    isBalanceLoading: boolean;
    refreshBalance: (apiKeyOverride?: string, force?: boolean) => Promise<void>;
}

const DEFAULT_CONFIG: AIConfig = {
    provider: 'freellmapi',
    apiKey: '',
    pollinationsApiKey: '',
    openrouterApiKey: '',
    nvidiaApiKey: '',
    freellmapiApiKey: '',
    freellmapiBaseUrl: 'http://127.0.0.1:31415/v1',
    temperature: 0.7,
    topP: 0.9,
};

const AIConfigContext = createContext<AIConfigContextType | undefined>(undefined);

export function AIConfigProvider({ children }: { children: React.ReactNode }) {
    const [storedConfig, setStoredConfig] = useLocalStorage<AIConfig>('mindscape-ai-config', DEFAULT_CONFIG);
    const [config, setConfig] = useState<AIConfig>(DEFAULT_CONFIG);
    const { user } = useUser();
    const userId = user?.id ?? null;

    const [, setHydrated] = useState(false);
    const [pollenBalance, setPollenBalance] = useState<number | null>(null);
    const [isBalanceLoading, setIsBalanceLoading] = useState(false);
    const isRefreshingRef = React.useRef(false);

    // SSE balance stream — provides real-time updates, replaces old 60s polling

    // Track if we're currently syncing from Supabase to prevent loops
    const isSyncingFromSupabase = React.useRef(false);
    const lastStoredConfigRef = React.useRef<string>('');
    const configRef = React.useRef<AIConfig>(DEFAULT_CONFIG);

    // Keep configRef in sync with config state
    React.useEffect(() => {
        configRef.current = config;
    }, [config]);

    const updateConfig = useCallback((updates: Partial<AIConfig>, persistProvider = true) => {
        const hasExplicitProvider = 'provider' in updates;

        setConfig(current => {
            const newConfig = { ...current, ...updates };

            // When the user explicitly selects a provider from the UI,
            // record it as manualProvider so it persists across syncs
            if (hasExplicitProvider && updates.provider) {
                newConfig.manualProvider = updates.provider;
                
                // Save default provider to Supabase user_settings
                if (userId && persistProvider) {
                    const supabase = getSupabaseClient();
                    saveUserProvider(supabase, userId, updates.provider)
                        .catch(err => console.error('Failed to save provider choice to Supabase:', err));
                }
            }

            // Auto-switch: only when the user hasn't made an explicit choice
            if (!hasExplicitProvider) {
                // If a manual selection was made previously, respect it
                if (newConfig.manualProvider) {
                    newConfig.provider = newConfig.manualProvider;
                } else {
                    // No manual choice: auto-switch based on available keys
                    if (newConfig.freellmapiApiKey) {
                        newConfig.provider = 'freellmapi';
                    } else if (newConfig.nvidiaApiKey) {
                        newConfig.provider = 'nvidia';
                    } else if (newConfig.openrouterApiKey) {
                        newConfig.provider = 'openrouter';
                    } else if (newConfig.pollinationsApiKey) {
                        newConfig.provider = 'pollinations';
                    }
                }
            }

            setStoredConfig(newConfig);
            return newConfig;
        });
        
        // If updates contains pollenBalance, update the separate state too if needed
        // but it's better to keep them in sync
        if (updates.pollenBalance !== undefined) {
             setPollenBalance(updates.pollenBalance ?? null);
        }
    }, [setStoredConfig, userId]);

    const resetConfig = useCallback(() => {
        setConfig(DEFAULT_CONFIG);
        setStoredConfig(DEFAULT_CONFIG);
        setPollenBalance(null);
        lastStoredConfigRef.current = '';
    }, [setStoredConfig]);

    const lastRefreshRef = React.useRef<number>(0);
    const refreshBalance = useCallback(async (apiKeyOverride?: string, force = false) => {
        // Skip on server - this can only work client-side with auth
        if (typeof window === 'undefined') return;

        // Pollen balance is a Pollinations-specific concept — skip for other providers.
        // Checking NVIDIA/OpenRouter balance would always return null/misleading data.
        if (configRef.current.provider !== 'pollinations') {
            setPollenBalance(null);
            return;
        }
        
        const apiKey = apiKeyOverride ?? configRef.current.pollinationsApiKey;
        if (!userId || !apiKey || (isRefreshingRef.current && !force)) {
            if (!apiKey) setPollenBalance(null);
            return;
        }

        // Throttle to once per 60s unless forced
        const now = Date.now();
        if (!force && now - lastRefreshRef.current < 60000) {
            console.log('⏳ Skipping balance refresh (throttled)');
            return;
        }

        lastRefreshRef.current = now;
        isRefreshingRef.current = true;
        setIsBalanceLoading(true);
        try {
            // Only send apiKey over the wire when explicitly testing a new unsaved key;
            // otherwise let the server resolve the authenticated user's stored key.
            const result = await checkPollenBalanceAction(
                apiKeyOverride ? { apiKey: apiKeyOverride } : {}
            );
            if (!result.error) {
                setPollenBalance(result.balance);
                updateConfig({ pollenBalance: result.balance });
            } else {
                // Don't treat as critical error - just log and keep app working
                console.warn('Balance check returned error (non-critical):', result.error);
                setPollenBalance(null);
            }
        } catch (error) {
            // Non-critical - don't break the app
            console.warn('Error refreshing pollen balance (non-critical):', error);
        } finally {
            isRefreshingRef.current = false;
            setIsBalanceLoading(false);
        }
    }, [userId, updateConfig]);

    // Balance updates are now event-driven (triggered after AI actions)
    // No more background SSE/Polling stream needed

    // Refresh balance when API key or provider changes in state (e.g. new key saved)
    useEffect(() => {
        if (config.provider === 'pollinations' && config.pollinationsApiKey && userId) {
            const id = setTimeout(() => { void refreshBalance(); }, 0);
            return () => clearTimeout(id);
        } else if (config.provider !== 'pollinations' || !config.pollinationsApiKey) {
            const id = setTimeout(() => setPollenBalance(null), 0);
            return () => clearTimeout(id);
        }
    }, [config.provider, config.pollinationsApiKey, userId, refreshBalance]);

    // Reset config when user logs out
    useEffect(() => {
        if (userId === null) {
            const id = setTimeout(() => resetConfig(), 0);
            return () => clearTimeout(id);
        }
    }, [userId, resetConfig]);

    // Sync state with local storage on mount and when storage changes
    useEffect(() => {
        // Only sync from localStorage if the change didn't come from Supabase
        if (!isSyncingFromSupabase.current && storedConfig) {
            const storedConfigStr = JSON.stringify(storedConfig);
            if (storedConfigStr !== lastStoredConfigRef.current) {
                lastStoredConfigRef.current = storedConfigStr;
                const id1 = setTimeout(() => setConfig(storedConfig), 0);
                if (storedConfig.pollenBalance !== undefined) {
                    const id2 = setTimeout(() => setPollenBalance(storedConfig.pollenBalance ?? null), 0);
                    return () => { clearTimeout(id1); clearTimeout(id2); };
                }
                return () => clearTimeout(id1);
            }
        }
        // Reset the flag after processing
        isSyncingFromSupabase.current = false;
    }, [storedConfig]);

    // Keep stable refs to avoid tearing down the realtime subscription on every render
    const setStoredConfigRef = React.useRef(setStoredConfig);
    const refreshBalanceRef = React.useRef(refreshBalance);
    useEffect(() => {
        setStoredConfigRef.current = setStoredConfig;
        refreshBalanceRef.current = refreshBalance;
    }, [setStoredConfig, refreshBalance]);

    // Sync with Supabase on user login - REAL-TIME LISTENER
    useEffect(() => {
        if (!userId) return;

        let cancelled = false;
        const supabase = getSupabaseClient();
        console.log('🔄 Setting up AI config listener for user:', userId);

        const applyRemoteConfig = (remoteConfig: Partial<AIConfig>) => {
            if (cancelled) return;
            const merged = {
                ...configRef.current,
                ...remoteConfig,
            };

            // If remoteConfig contains an explicit saved provider choice, respect it
            if (remoteConfig.provider) {
                merged.provider = remoteConfig.provider;
                merged.manualProvider = remoteConfig.provider;
            } else {
                // Respect manual provider selection when syncing from Supabase
                const manualProv = configRef.current.manualProvider;
                if (manualProv) {
                    merged.provider = manualProv;
                } else {
                    // No manual choice: auto-switch based on available keys
                    if (merged.freellmapiApiKey) {
                        merged.provider = 'freellmapi';
                    } else if (merged.nvidiaApiKey) {
                        merged.provider = 'nvidia';
                    } else if (merged.openrouterApiKey) {
                        merged.provider = 'openrouter';
                    } else if (merged.pollinationsApiKey) {
                        merged.provider = 'pollinations';
                    }
                }
            }

            const newConfigStr = JSON.stringify(merged);
            if (newConfigStr !== lastStoredConfigRef.current) {
                lastStoredConfigRef.current = newConfigStr;
                isSyncingFromSupabase.current = true;
                configRef.current = merged;
                setConfig(merged);
                setStoredConfigRef.current(merged);
                console.log('✅ AI Config synced from Supabase');
            }
            // Fetch balance after sync if Pollinations is active and key is present
            if (merged.provider === 'pollinations' && merged.pollinationsApiKey) {
                refreshBalanceRef.current(merged.pollinationsApiKey);
            }
        };

        // 1. Initial fetch (uses safe helper with fallback for unmigrated freellmapi columns)
        const fetchSettings = async () => {
            try {
                const [settings, providerRes] = await Promise.all([
                    getUserImageSettings(supabase, userId),
                    supabase
                        .from('user_settings')
                        .select('provider')
                        .eq('user_id', userId)
                        .single(),
                ]);

                if (cancelled) return;

                if (settings) {
                    const remoteUpdates: Partial<AIConfig> = {
                        pollinationsApiKey: settings.pollinationsApiKey || '',
                        openrouterApiKey: settings.openrouterApiKey || '',
                        nvidiaApiKey: settings.nvidiaApiKey || '',
                        imageModel: settings.imageModel || '',
                        textModel: settings.textModel || '',
                    };
                    if (settings.freellmapiApiKey !== undefined) {
                        remoteUpdates.freellmapiApiKey = settings.freellmapiApiKey || '';
                    }
                    if (settings.freellmapiBaseUrl !== undefined) {
                        remoteUpdates.freellmapiBaseUrl = settings.freellmapiBaseUrl || DEFAULT_CONFIG.freellmapiBaseUrl;
                    }
                    if (providerRes.data?.provider) {
                        remoteUpdates.provider = providerRes.data.provider as AIProvider;
                    }
                    applyRemoteConfig(remoteUpdates);
                } else if (providerRes.data?.provider) {
                    applyRemoteConfig({ provider: providerRes.data.provider as AIProvider });
                }
            } catch (err) {
                console.warn('Failed to fetch AI config settings:', err);
            } finally {
                if (!cancelled) setHydrated(true);
            }
        };

        fetchSettings();

        // 2. Realtime subscription
        const channel = supabase
            .channel(`public:user_settings:user_id=eq.${userId}`)
            .on('postgres_changes', { 
                event: '*', 
                schema: 'public', 
                table: 'user_settings', 
                filter: `user_id=eq.${userId}` 
            }, (payload) => {
                const data = payload.new as any;
                if (data) {
                    const remoteUpdates: Partial<AIConfig> = {
                        pollinationsApiKey: data.pollinations_api_key || '',
                        openrouterApiKey: data.openrouter_api_key || '',
                        nvidiaApiKey: data.nvidia_api_key || '',
                        imageModel: data.image_model || '',
                        textModel: data.text_model || '',
                    };
                    if ('freellmapi_api_key' in data) {
                        remoteUpdates.freellmapiApiKey = data.freellmapi_api_key || '';
                    }
                    if ('freellmapi_base_url' in data) {
                        remoteUpdates.freellmapiBaseUrl = data.freellmapi_base_url || DEFAULT_CONFIG.freellmapiBaseUrl;
                    }
                    if (data.provider) {
                        remoteUpdates.provider = data.provider as AIProvider;
                    }
                    applyRemoteConfig(remoteUpdates);
                }
            })
            .subscribe();

        return () => {
            cancelled = true;
            console.log('🔄 Cleaning up AI config listener');
            supabase.removeChannel(channel);
        };
    }, [userId]);

    const value = useMemo(
        () => ({ config, updateConfig, resetConfig, pollenBalance, isBalanceLoading, refreshBalance }),
        [config, updateConfig, resetConfig, pollenBalance, isBalanceLoading, refreshBalance]
    );

    return (
        <AIConfigContext.Provider value={value}>
            {children}
        </AIConfigContext.Provider>
    );
}

export function useAIConfig() {
    const context = useContext(AIConfigContext);
    if (context === undefined) {
        throw new Error('useAIConfig must be used within an AIConfigProvider');
    }
    return context;
}
