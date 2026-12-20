import React from 'react';
import { BikeProfileTab, type BikeProfileTabProps } from './BikeProfileTab';

export type BikeTabProps = BikeProfileTabProps;

export const BikeTab: React.FC<BikeTabProps> = (props) => {
  return <BikeProfileTab {...props} />;
};

export default BikeTab;
