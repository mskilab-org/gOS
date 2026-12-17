import React, { Component } from "react";
import { withTranslation } from "react-i18next";
import { connect } from "react-redux";
import { withRouter } from "react-router-dom";
import { Skeleton, Affix, Tabs } from "antd";
import HeaderPanel from "../../components/headerPanel";
import SummaryTab from "../../tabs/summaryTab";
import FilteredEventsTab from "../../tabs/filteredEventsTab";
import TracksTab from "../../tabs/tracksTab";
import Wrapper from "./index.style";
import PopulationTab from "../../tabs/populationTab";
import SageQcTab from "../../tabs/sageQcTab";
import BinQCTab from "../../tabs/binQCTab";
import SignaturesTab from "../../tabs/signaturesTab";
import ExpressionTab from "../../tabs/expressionTab";
import settingsActions from "../../redux/settings/actions";
import { getSourceCaseIdentity } from "../../helpers/browseScope";
import { getCurrentUserId, userAuthRepository } from "../../helpers/userAuth";
import {
  getCaseReviewStorageKey,
  readCaseReviewStatus,
  saveCaseReviewStatus,
} from "../../helpers/caseReviewStatus";
import {
  firstEnabledDetailTab,
  getDetailTabAvailability,
} from "../../helpers/detailTabAvailability";

const { updateTab, updateDomains, updateCaseReport } = settingsActions;

export class DetailView extends Component {
  lastViewedKey = null;

  componentDidMount() {
    this.redirectDisabledTab();
    userAuthRepository.emitter.on("userChanged", this.markCaseViewed);
    this.markCaseViewed();
  }

  componentDidUpdate(prevProps) {
    if (
      prevProps.tab !== this.props.tab ||
      prevProps.tabAvailability !== this.props.tabAvailability
    ) {
      this.redirectDisabledTab();
    }
    if (prevProps.datasetId !== this.props.datasetId || prevProps.report !== this.props.report) {
      this.lastViewedKey = null;
    }
    this.markCaseViewed();
  }

  componentWillUnmount() {
    userAuthRepository.emitter.off("userChanged", this.markCaseViewed);
  }

  markCaseViewed = () => {
    const { loading, error, pair, metadata, datasetId, report } = this.props;
    const identity = getSourceCaseIdentity(metadata);
    // Only count a rendered, loaded case, never a pending or stale selection.
    if (loading || error || !pair || !identity ||
      identity.datasetId !== `${datasetId}` || identity.caseReportId !== `${report}`) return;
    const key = getCaseReviewStorageKey({ ...identity, userId: getCurrentUserId() });
    // A re-render of this visit must not undo a later “Mark as unread” in another tab.
    if (key !== this.lastViewedKey &&
      (readCaseReviewStatus(key).viewed || saveCaseReviewStatus(key, "viewed", true))) {
      this.lastViewedKey = key;
    }
  };

  redirectDisabledTab = () => {
    const { tab, tabAvailability, updateTab } = this.props;
    const activeTab = tab.toString();
    if (tabAvailability[activeTab] !== false) return;

    const firstEnabledTab = firstEnabledDetailTab(tabAvailability);
    if (firstEnabledTab && firstEnabledTab !== activeTab) {
      updateTab(firstEnabledTab);
    }
  };

  handleTabChanged = (tab) => {
    const { updateTab } = this.props;
    updateTab(tab);
  };

  handleBackToResults = () => {
    this.props.updateCaseReport(null);
  };

  render() {
    const {
      t,
      loading,
      pair,
      tab,
      tabAvailability,
      canReturnToResults,
    } = this.props;
    if (!pair) {
      return null;
    }
    const tabs = {
      0: <SummaryTab />,
      1: <FilteredEventsTab />,
      2: <TracksTab />,
      3: <PopulationTab />,
      4: <SageQcTab />,
      5: <BinQCTab />,
      6: <SignaturesTab />,
      7: <ExpressionTab />,
    };
    let tabsOrder = [0, 1, 2, 3, 4, 5, 6, 7];
    return (
      <Wrapper>
        <Skeleton active loading={loading}>
          <Affix offsetTop={0}>
            <div className="ant-home-header-container">
              <HeaderPanel
                canReturnToResults={canReturnToResults}
                onBackToResults={this.handleBackToResults}
              />
            </div>
          </Affix>
          <div className="ant-home-content-container">
            <Tabs
              defaultActiveKey="1"
              activeKey={tab.toString()}
              onChange={(tab) => this.handleTabChanged(tab)}
              items={tabsOrder.map((key) => ({
                key: key.toString(),
                label: t(`containers.detail-view.tabs.tab${key}`),
                children: tabs[key],
                disabled: tabAvailability[key] === false,
              }))}
            />
          </div>
        </Skeleton>
      </Wrapper>
    );
  }
}
DetailView.propTypes = {};
DetailView.defaultProps = {};
const mapDispatchToProps = (dispatch) => ({
  updateCaseReport: (report) => dispatch(updateCaseReport(report)),
  updateTab: (tab) => dispatch(updateTab(tab)),
  updateDomains: (domains) => dispatch(updateDomains(domains)),
});
const mapStateToProps = (state) => ({
  canReturnToResults: (state.CaseReports.reports || []).length > 0,
  loading: state.CaseReport.loading,
  error: state.CaseReport.error,
  metadata: state.CaseReport.metadata,
  datasetId: state.Settings.dataset?.id,
  report: state.Settings.report,
  pair: state.CaseReport.metadata?.pair,
  tab: state.Settings.tab,
  chromoBins: state.Settings.chromoBins,
  defaultDomain: state.Settings.defaultDomain,
  tabAvailability: getDetailTabAvailability(state),
});
export default connect(
  mapStateToProps,
  mapDispatchToProps
)(withRouter(withTranslation("common")(DetailView)));
