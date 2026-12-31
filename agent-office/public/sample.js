'use strict';
// The sample office: made-up sessions, shown only when the office itself says that it is the sample (npm run demo).
const SAMPLE=[
{id:'windows',name:'Fix the empty window list',short:'Fix the empty window list',place:'agent-room',boxes:[
 B('r','Request','Fix the empty window list and add a retry','',[-.9,4,0],REQ,'You',['Fix the empty window list and add a retry.','Three goals came out of this request.','You sent it at 9:14 PM.','Nothing to test here.']),
 B('o','Orchestrator','Runs five sub-agents and joins their results','Working',[0,1.85,-.4],ORC,'Claude',['Split the request, hand out the work and bring back one answer.','Waits for Code and Tests.','Read the request.\nAsked for goals.\nStarted five sub-agents.','Wait until goals 2 and 3 are proved.']),
 B('m','Memory','14 files, 3 goals','',[-4.75,1.85,-.4],CYL,'',['Keeps what the team has read and decided.','14 files and 3 goals.','Filled by Search.\nRead by Code and Docs.','Nothing to test here.'],'cyl'),
 B('p','Response','Nothing yet','',[4.75,1.85,-.4],[2.5,1.3,.3],'',['The one answer that comes back to you.','Waits for goals 2 and 3.','No answer has been sent.','Nothing to test yet.']),
 B('d','Designer and goal setter','1 of 3 goals proved','Working',[0,-.45,-.8],[4.9,1.45,.32],'Claude',['Turn the request into goals that a test can prove.','Compares the drawing with the page.','Wrote 3 goals.\nGave each one a test.\nClosed goal 1.','Browser check for goal 2.']),
 B('a','Search','Goal 1: read 14 files','Finished',[-5.8,-2.95,-1.2],SUB,'Claude',['Goal 1: find where the window list comes from.','Finished 11 minutes ago.','Read 14 files.\nFound the empty answer.\nWrote it to Memory.',NONE]),
 B('b','Code','Goal 2: step 4 of 5','Working',[-2.9,-2.95,-1.2],SUB,'Codex',['Goal 2: ask again when the list comes back empty.','Step 4 of 5: tries the retry with a slow start.','Read 6 files.\nChanged 2 files.\nTests failed once.\nChanged 1 file.','Run npm test. It passed before, but 2 edits came after that.']),
 B('t','Tests','Goal 2: npm test failed','Check failed',[0,-2.95,-1.2],SUB,'Codex',['Goal 2: prove that the retry works.','1 of 42 tests failed 2 minutes ago.','Wrote 2 tests.\nRan npm test.\n1 test failed.','Run the failed test alone after the next edit.']),
 B('w','Browser','Goal 1: 6 checks passed','Proved',[2.9,-2.95,-1.2],SUB,'Claude',['Goal 1: show every open window.','Proved 4 minutes ago.','Opened the page.\nTried 3 window sizes.\n6 checks passed.',NONE]),
 B('x','Docs','Goal 3: changed 1 page','Not proved',[5.8,-2.95,-1.2],SUB,'Codex',['Goal 3: explain the retry on the help page.','Finished, but nothing has checked it.','Read Memory.\nChanged 1 page.','Check the links on the help page.'])],
 links:[['r','o'],['o','m','side'],['o','p','side'],['o','d'],['d','a'],['d','b'],['d','t'],['d','w'],['d','x'],['d','o','back']],
 alone:[['Rename the exports','npm test passed','Proved','Claude'],['Read the new docs','Wrote a short note','Finished','Codex']]},
{id:'calendar',name:'Move the calendar to the new sync',short:'Move the calendar',place:'planner-app',boxes:[
 B('r','Request','Move the calendar to the new sync','',[-.9,4,0],REQ,'You',['Move the calendar to the new sync.','One goal came out of this request.','You sent it at 10:23 PM.','Nothing to test here.']),
 B('o','Orchestrator','Works alone, stopped at step 3 of 6','Needs you',[0,1.85,-.4],ORC,'Codex',['Move every event without losing one.','Stopped. It needs an answer from you.','Read 9 files.\nChanged 4 files.\nFound old events.','Run npm run test:sync.']),
 B('m','Memory','9 files','',[-4.75,1.85,-.4],CYL,'',['Keeps what was read.','9 files.','Filled by the orchestrator.','Nothing to test here.'],'cyl'),
 B('q','Question for you','Should old events be kept or replaced?','Needs you',[0,-.5,-.8],[4.9,1.6,.32],'Codex',['Move every event to the new sync without losing one.','Stopped since 10:41 PM. It cannot go on without your answer.','Found 212 old events.\n9 of them clash with new ones.','Keep: all 212 stay, and 9 show twice.\nReplace: the 9 new ones win, and the old 9 are gone.']),
 B('a','Search','12 searches','Finished',[-3.1,-2.95,-1.2],SUB,'Codex',['Find every place that uses the old sync.','Finished.','Ran 12 searches.',NONE]),
 B('e','Edits','4 files, no check yet','Not proved',[0,-2.95,-1.2],SUB,'Codex',['Write the new sync.','4 files changed, and nothing has checked them.','Changed 4 files.','Run npm run test:sync.']),
 B('c','Terminal','7 commands','Finished',[3.1,-2.95,-1.2],SUB,'Codex',['Run the project commands.','Finished.','7 commands, none failed.',NONE])],
 links:[['r','o'],['o','m','side'],['o','q'],['q','a'],['q','e'],['q','c']],
 alone:[['Fix the time zone','2 files, no check yet','Not proved','Codex'],['Clean the test data','18 checks passed','Proved','Claude']]},
{id:'help',name:'Check every help page',short:'Check every help page',place:'help-site',crowd:[5,4,3],boxes:[
 B('r','Request','Check every help page for wrong steps','',[-1.05,2.2,.7],REQ,'You',['Check every help page for wrong steps.','One helper for each page.','You sent it at 8:02 PM.','Nothing to test here.']),
 B('o','Orchestrator','','Working',[0,.02,.1],ORC,'Claude',['Give each page to one helper and join the results.','','Listed the pages.\nStarted one helper for each.',''])],
 links:[['r','o']],
 alone:[['Shorten the help','Page 3 of 7','Working','Claude'],['Update the icons','Changed 12 icons','Finished','Codex']]},
{id:'morning',name:'Morning report',short:'Morning report',place:'Daily job, weekdays at 6:00 AM',boxes:[
 B('s','Schedule','Weekdays at 6:00 AM','',[-.9,4,0],REQ,'',['Start the report every weekday.','Next run: Monday at 6:00 AM.','Ran 20 times this month.','Nothing to test here.']),
 B('n','News','22 articles','Finished',[-3.6,1.8,-.4],SUB,'Codex',['Collect the news.','Finished at 6:04 AM.','Read 8 sites.\nKept 22 articles.',NONE]),
 B('p','Prices','14 numbers','Finished',[0,1.8,-.4],SUB,'Codex',['Collect the prices.','Finished at 6:02 AM.','14 numbers, each with a source.',NONE]),
 B('d','Dates','3 events','Finished',[3.6,1.8,-.4],SUB,'Codex',['Collect the dates of the week.','Finished at 6:01 AM.','3 events.',NONE]),
 B('m','Notes','39 items','',[-3.6,-.5,-.8],CYL,'',['Keeps what the three collectors found.','39 items.','Filled by News, Prices and Dates.','Nothing to test here.'],'cyl'),
 B('w','Write the report','Working for 3 minutes','Working',[1.6,-.5,-.8],[4.6,1.5,.32],'Claude',['Write one page from the notes.','Writes the second part.','Read 39 items.\nWrote the first part.','Check that every number has its source.']),
 B('t','Translate','Waits for the report','Waiting',[-1.4,-2.95,-1.2],SUB,'Claude',['Translate the finished report.','Waits for the report.','Has not started.','Compare the numbers in both versions.']),
 B('e','Send','Waits for both versions','Waiting',[3.2,-2.95,-1.2],SUB,'Codex',['Send both versions together.','Waits for both versions.','Has not started.','Check that both files exist and are not empty.'])],
 links:[['s','n'],['s','p'],['s','d'],['n','m'],['p','m'],['d','m'],['m','w','side'],['w','t'],['w','e']],
 alone:[['Find the slow query','Still 4 seconds','Check failed','Codex'],['Sort the photo folder','0 files lost','Proved','Claude']]},
{id:'settings',name:'Tidy the settings page',short:'Tidy the settings page',place:'planner-app',boxes:[
 B('r','Request','Make the settings page easier to read','',[-.9,4,0],REQ,'You',['Make the settings page easier to read.','One goal came out of this request.','You sent it at 7:40 PM.','Nothing to test here.']),
 B('o','Orchestrator','Worked alone and finished','Proved',[0,1.85,-.4],ORC,'Claude',['Make the settings page easier to read.','Finished 1 hour ago.','Changed 3 files.\nRan 2 checks.\nBoth passed.',NONE]),
 B('p','Response','Ready for you to read','Finished',[4.75,1.85,-.4],[2.5,1.3,.3],'',['The answer that came back to you.','Sent at 8:05 PM.','3 files changed, 2 checks passed.',NONE]),
 B('f','Files','3 files changed','Finished',[-1.75,-.6,-.8],SUB,'Claude',['Change the page.','Finished.','Changed 3 files.',NONE]),
 B('c','Checks','2 of 2 passed','Proved',[1.75,-.6,-.8],SUB,'Claude',['Prove that the page works.','Both passed after the last edit.','Ran npm test.\nOpened the page.',NONE])],
 links:[['r','o'],['o','p','side'],['o','f'],['o','c']],
 alone:[['Write the change list','Reads 31 changes','Working','Codex'],['Try the new font','3 pictures made','Finished','Claude']]}];
// The 60 helpers of the third session: one article each
const PAGES='Create a room|Name your project|Choose a workspace|Invite a teammate|Pick a window|Refresh the window list|Share a second window|Pause screen sharing|Switch shared windows|Stop screen sharing|Crop a screenshot|Hide sensitive details|Draw on a screenshot|Undo an annotation|Preview a screenshot|Send a screenshot|Choose a microphone|Test your microphone|Mute your mic|Use push to talk|Choose a voice|Read replies aloud|Change playback speed|Interrupt a reply|Connect Claude|Connect Codex|Switch accounts|Renew a sign-in|Choose a model|Set a spending limit|Check usage|Review a request|Preview a file change|Approve one edit|Reject a command|Revoke folder access|Assign a lead agent|Add a reviewer|Set a goal|Split a task|Assign a tool|Start a helper|View agent activity|Trace a handoff|Inspect a failed test|Retry a check|Compare two results|Stop all agents|Save a room setup|Pin a session|Search past sessions|Read the activity log|Resume a session|Rename a session|Export a transcript|Review project memory|Remove a saved note|Schedule a daily job|Skip the next run|Archive a project'.split('|');
const WRONG={8:{found:'Muting leaves the screen shared. The preview kept moving after the click.',steps:['Share a window','Click Mute','Check the preview'],bad:1,test:'Click Pause and verify that the preview freezes.'},
 34:{found:'“Always allow” also covers later edits. The next edit did not ask.',steps:['Open the request','Read the change','Pick “Always allow”'],bad:2,test:'Pick “Allow once” and verify that the next edit asks again.'},
 53:{found:'“New room” opens an empty session. The old replies were not there.',steps:['Click “New room”','Find the session','Read the last reply'],bad:0,test:'Choose “Resume” in History and verify that the last reply is there.'}};
PAGES.forEach((page,i)=>{const n=i+1,w=WRONG[n],st=w?'Check failed':i%4===1||n===31?'Working':'Finished';
 SAMPLE[2].boxes.push({id:'h'+n,n,t:'Helper '+String(n).padStart(2,'0'),line:page,page,st,who:i%3?'Codex':'Claude',shape:'cube',s:[.72,.72,.72],steps:w,
  d:['Follow the steps in “'+page+'” and compare them with the app.',w?w.found:st==='Working'?'Follows the steps in the demo room.':'Every step matched the app.',w?'':st==='Working'?'Opened the page.\nTries each step in order.':'Opened the page.\nTried each step.\nCompared it with the app.',w?w.test:st==='Working'?'Compare the last step with the app.':NONE]})});
// What two of the agents did, and one whose work you can accept without proof. Nothing of that is saved.
SAMPLE[0].boxes[1].a={id:'windows',lastEdit:0,open:true,done:false,team:true,older:0,shot:0,check:'Latest check: “npm test” failed.',log:[
 {at:'9:41 PM',word:'Check failed',text:'npm test',bad:true},{at:'9:38 PM',word:'Edited',text:'windows.js',bad:false},{at:'9:33 PM',word:'Check passed',text:'npm test',bad:false},{at:'9:26 PM',word:'Said',text:'The empty list comes from a slow start. Code adds a retry.',bad:false},{at:'9:14 PM',word:'You wrote',text:'Fix the empty window list and add a retry.',bad:false}]};
SAMPLE[4].boxes[1].a={id:'settings',lastEdit:0,open:false,done:false,team:false,older:0,shot:0,check:'Latest check: “npm test” passed.',log:[
 {at:'8:05 PM',word:'Said',text:'The page is ready for you to read.',bad:false},{at:'8:03 PM',word:'Check passed',text:'npm test',bad:false},{at:'7:58 PM',word:'Edited',text:'settings.html',bad:false},{at:'7:40 PM',word:'You wrote',text:'Make the settings page easier to read.',bad:false}]};
