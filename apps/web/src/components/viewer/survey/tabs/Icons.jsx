import { SurveyIcon } from '../SurveyIcon';
export default function Icon({name, size, ...props}) {
  if (name === 'homeTab') return <svg width={size} height={size} viewBox="0 0 192 192" fill="none" stroke="currentColor" strokeWidth="12" aria-hidden="true" {...props}><path d="M41.733 160.134v-59.2H21.999L96 31.865l74 69.067h-19.733v59.201H110.8v-44.4H81.2v44.4z" strokeLinejoin="round"/></svg>;
  return <SurveyIcon name={name} size={size} {...props}/>;
}
