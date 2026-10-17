// SPDX-License-Identifier: MIT
/** A native-manager/render failure withdraws only this optional worker. The
 * enclosing camera observation and recorder siblings remain mounted. */
export function createWorkerBoundary(React){
 return class WorkerBoundary extends React.Component {
  state={failed:false};
  static getDerivedStateFromError(){return{failed:true};}
  componentDidCatch(){this.props.onFailure();}
  render(){return this.state.failed?null:this.props.children;}
 };
}
