import React from 'react';
import { AuthGate } from '../components/AuthGate';

export const HomePage: React.FC = () => {
  return <AuthGate />;
};