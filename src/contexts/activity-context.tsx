'use client';

import { createContext, useContext, useState, useCallback, useMemo, ReactNode } from 'react';
import { MindMapStatus } from '@/hooks/use-mind-map-stack';

interface ActivityContextType {
    status: MindMapStatus;
    setStatus: (status: MindMapStatus) => void;
    activeTaskName: string | null;
    setActiveTaskName: (name: string | null) => void;
}

const ActivityContext = createContext<ActivityContextType | undefined>(undefined);

export function ActivityProvider({ children }: { children: ReactNode }) {
    const [status, setStatusState] = useState<MindMapStatus>('idle');
    const [activeTaskName, setActiveTaskNameState] = useState<string | null>(null);

    const setStatus = useCallback((newStatus: MindMapStatus) => {
        setStatusState(prev => prev === newStatus ? prev : newStatus);
    }, []);

    const setActiveTaskName = useCallback((newName: string | null) => {
        setActiveTaskNameState(prev => prev === newName ? prev : newName);
    }, []);

    const value = useMemo(() => ({
        status,
        setStatus,
        activeTaskName,
        setActiveTaskName
    }), [status, setStatus, activeTaskName, setActiveTaskName]);

    return (
        <ActivityContext.Provider value={value}>
            {children}
        </ActivityContext.Provider>
    );
}

export function useActivity() {
    const context = useContext(ActivityContext);
    if (context === undefined) {
        throw new Error('useActivity must be used within an ActivityProvider');
    }
    return context;
}
