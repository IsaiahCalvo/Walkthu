# SPDX-License-Identifier: MIT
"""Timestamp + XY reference association only. Never parses quaternion columns."""
import math
MAX_BRACKET_NS=20_000_000
EXPECTED_REFERENCE_ROWS=16541

def positions_at_lines(lines,targets,expected_rows=EXPECTED_REFERENCE_ROWS):
 targets=sorted(set(targets))
 if any(type(t)is not int or t<0 for t in targets):raise ValueError('exact-source-targets')
 answers={t:None for t in targets};prior=None;count=0;cursor=0;max_width=0
 def xy(fields):
  value=[float(fields[1]),float(fields[2])]
  if not all(math.isfinite(v)for v in value):raise ValueError('finite-reference-XY')
  return value
 for line in lines:
  if len(line)>4096:raise ValueError('bounded-reference-line')
  if not line.strip()or line.startswith('#'):continue
  fields=line.strip().split(',')
  if len(fields)!=8:raise ValueError('official-eight-field-reference')
  token=fields[0].strip()
  if not token.isascii()or not token.isdigit():raise ValueError('exact-reference-nanoseconds')
  now=int(token)
  if prior and now<=prior[0]:raise ValueError('strict-reference-timestamp-order')
  count+=1
  if count>expected_rows:raise ValueError('fixed-reference-denominator')
  while cursor<len(targets)and targets[cursor]<=now:
   t=targets[cursor]
   if t==now:answers[t]={'x':xy(fields)[0],'y':xy(fields)[1],'bracket_ns':0}
   elif prior and prior[0]<=t and now-prior[0]<=MAX_BRACKET_NS:
    a=xy(prior[1]);b=xy(fields);fraction=(t-prior[0])/(now-prior[0]);answers[t]={'x':a[0]+fraction*(b[0]-a[0]),'y':a[1]+fraction*(b[1]-a[1]),'bracket_ns':now-prior[0]};max_width=max(max_width,now-prior[0])
   cursor+=1
  prior=(now,fields)
 if count!=expected_rows:raise ValueError('fixed-reference-row-count')
 return answers,{'reference_rows':count,'requested_targets':len(targets),'available':sum(v is not None for v in answers.values()),'max_bracket_ns':max_width,'orientation_fields_parsed':0,'extrapolation':False,'clock_offset_fit':False}
