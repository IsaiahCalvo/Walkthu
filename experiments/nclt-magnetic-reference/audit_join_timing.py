"""Post-generation clock-only audit; never supplies or substitutes pose labels."""
import argparse
from bisect import bisect_right
import json
from pathlib import Path
from engine import exact_time


def audit(cache):
    dense=[exact_time(line.split(',',1)[0]) for line in (cache/'groundtruth_2012-01-08.csv').open()]
    covariance=[exact_time(line.split(',',1)[0]) for line in (cache/'cov_2012-01-08.csv').open()]
    ages=[];nearest=[];missing=0
    for t in covariance:
        i=bisect_right(dense,t)-1
        if i<0:missing+=1;continue
        ages.append((t-dense[i])/1e6)
        options=dense[max(0,i):min(len(dense),i+2)]
        nearest.append(min(abs(t-q) for q in options)/1e6)
    ages.sort();nearest.sort()
    return {'evidence':'timing_only_postgeneration_graph_join_diagnostic_no_pose_values_no_label_substitution',
            'covariance_rows':len(covariance),'exact_timestamp_joins':len(set(covariance)&set(dense)),
            'missing_past_dense_row':missing,
            'nearest_past_dense_row_age_s':{'count':len(ages),'minimum':min(ages,default=None),'median':ages[len(ages)//2] if ages else None,'maximum':max(ages,default=None)},
            'nearest_any_dense_row_absolute_offset_s':{'count':len(nearest),'median':nearest[len(nearest)//2] if nearest else None,'maximum':max(nearest,default=None)},
            'limits':['These offsets do not establish source-clock error or exact node poses',
                      'No values substituted into graph-tier score; it remains unknown',
                      'Future rows in nearest-any diagnostic are timing metadata only, never score labels']}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--cache',type=Path,required=True);parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args();args.output.write_text(json.dumps(audit(args.cache),indent=2)+'\n')
