/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db, OperationType } from '../lib/firebase';
import { Alumni, AlumniRequest } from '../types';
import { playAlert } from '../lib/alertSound';
import { useAdminAuth } from './AdminAuthContext';
import { logAndNormalizeFirestorePermission } from '../lib/alumniModeration';

interface AlumniAlertsContextValue {
  pendingAlumni: Alumni[];
  pendingRequests: AlumniRequest[];
  pendingAlumniCount: number;
  pendingRequestCount: number;
  totalPendingCount: number;
  loading: boolean;
  pulseTick: number;
  indexError: string | null;
}

const AlumniAlertsContext = createContext<AlumniAlertsContextValue | undefined>(undefined);

export const AlumniAlertsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAuthorized, isEditor } = useAdminAuth();

  const [pendingAlumni, setPendingAlumni] = useState<Alumni[]>([]);
  const [pendingRequests, setPendingRequests] = useState<AlumniRequest[]>([]);
  const [loadingAlumni, setLoadingAlumni] = useState(true);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [pulseTick, setPulseTick] = useState(0);
  const [indexError, setIndexError] = useState<string | null>(null);

  const initialAlumniDoneRef = useRef(false);
  const initialRequestsDoneRef = useRef(false);

  useEffect(() => {
    if (!user || !isAuthorized || !isEditor) {
      setPendingAlumni([]);
      setPendingRequests([]);
      setLoadingAlumni(false);
      setLoadingRequests(false);
      setIndexError(null);
      initialAlumniDoneRef.current = false;
      initialRequestsDoneRef.current = false;
      return;
    }

    initialAlumniDoneRef.current = false;
    initialRequestsDoneRef.current = false;
    setLoadingAlumni(true);
    setLoadingRequests(true);
    setIndexError(null);

    const pendingAlumniQuery = query(
      collection(db, 'alumni'),
      where('status', '==', 'pending')
    );

    const pendingRequestsQuery = query(
      collection(db, 'alumni_requests'),
      where('status', 'in', ['pending', 'in_review'])
    );

    const unsubAlumni = onSnapshot(
      pendingAlumniQuery,
      (snapshot) => {
        const list: Alumni[] = [];
        snapshot.forEach((d) => {
          list.push({ id: d.id, ...d.data() } as Alumni);
        });
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setPendingAlumni(list);
        setLoadingAlumni(false);

        if (!initialAlumniDoneRef.current) {
          initialAlumniDoneRef.current = true;
          return;
        }

        const hasAdded = snapshot.docChanges().some((c) => c.type === 'added');
        if (hasAdded) {
          setPulseTick((t) => t + 1);
          void playAlert({ urgent: false });
        }
      },
      (error) => {
        console.error('AlumniAlerts (alumni) onSnapshot error:', error);
        logAndNormalizeFirestorePermission(error, OperationType.LIST, 'alumni');
        setLoadingAlumni(false);
        const msg = error instanceof Error ? error.message : String(error);
        if (msg.toLowerCase().includes('index')) {
          setIndexError(msg);
        }
      }
    );

    const unsubRequests = onSnapshot(
      pendingRequestsQuery,
      (snapshot) => {
        const list: AlumniRequest[] = [];
        snapshot.forEach((d) => {
          list.push({ id: d.id, ...d.data() } as AlumniRequest);
        });
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setPendingRequests(list);
        setLoadingRequests(false);

        if (!initialRequestsDoneRef.current) {
          initialRequestsDoneRef.current = true;
          return;
        }

        const addedDocs = snapshot.docChanges().filter((c) => c.type === 'added');
        if (addedDocs.length > 0) {
          const isUrgent = addedDocs.some((c) => {
            const reqType = (c.doc.data() as AlumniRequest).type;
            return reqType === 'remove' || reqType === 'withdraw_consent';
          });
          setPulseTick((t) => t + 1);
          void playAlert({ urgent: isUrgent });
        }
      },
      (error) => {
        console.error('AlumniAlerts (alumni_requests) onSnapshot error:', error);
        logAndNormalizeFirestorePermission(error, OperationType.LIST, 'alumni_requests');
        setLoadingRequests(false);
        const msg = error instanceof Error ? error.message : String(error);
        if (msg.toLowerCase().includes('index')) {
          setIndexError(msg);
        }
      }
    );

    return () => {
      unsubAlumni();
      unsubRequests();
    };
  }, [user, isAuthorized, isEditor]);

  const pendingAlumniCount = pendingAlumni.length;
  const pendingRequestCount = pendingRequests.length;
  const totalPendingCount = pendingAlumniCount + pendingRequestCount;

  return (
    <AlumniAlertsContext.Provider
      value={{
        pendingAlumni,
        pendingRequests,
        pendingAlumniCount,
        pendingRequestCount,
        totalPendingCount,
        loading: loadingAlumni || loadingRequests,
        pulseTick,
        indexError,
      }}
    >
      {children}
    </AlumniAlertsContext.Provider>
  );
};

export function usePendingAlumniAlerts(): AlumniAlertsContextValue {
  const ctx = useContext(AlumniAlertsContext);
  if (!ctx) {
    throw new Error('usePendingAlumniAlerts must be used within AlumniAlertsProvider');
  }
  return ctx;
}
