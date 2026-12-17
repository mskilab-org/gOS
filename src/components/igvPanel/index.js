import React, { Component } from "react";
import PropTypes from "prop-types";
import { connect } from "react-redux";
import handleViewport from "react-in-viewport";
import { Card, Space, Tooltip, Button, message, Row, Col } from "antd";
import { withTranslation } from "react-i18next";
import {
  AiOutlineDownload,
  AiOutlineDown,
  AiOutlineRight,
} from "react-icons/ai";
import {
  downloadCanvasAsPng,
  transitionStyle,
  domainsToLocation,
} from "../../helpers/utility";
import ErrorPanel from "../errorPanel";
import * as htmlToImage from "html-to-image";
import logo from "../../assets/images/igv-logo.png";
import Wrapper from "./index.style";
import IgvPlot from "../igvPlot";
import GdcTokenPrompt from "../gdcTokenPrompt";
import settingsActions from "../../redux/settings/actions";
import igvActions from "../../redux/igv/actions";
import {
  setGdcToken,
  clearGdcToken,
  verifyGdcToken,
} from "../../services/alignmentSources/GdcSliceAlignmentSource";
import { isControlled, unlock } from "../../services/controlledAccess";

const { updateDomains } = settingsActions;

const margins = {
  padding: 0,
  gap: 0,
};

export class IgvPanel extends Component {
  container = null;
  domains = [];

  state = {
    visible: Boolean(this.props.defaultVisible),
  };

  onDownloadButtonClicked = () => {
    htmlToImage
      .toCanvas(this.container, { pixelRatio: 2 })
      .then((canvas) => {
        downloadCanvasAsPng(
          canvas,
          `${this.props.title.replace(/\s+/g, "_").toLowerCase()}.png`
        );
      })
      .catch((error) => {
        message.error(this.props.t("general.error", { error }));
      });
  };

  handleUpdateDomain = (domain, index) => {
    if (this.props.domains[index]?.toString() !== domain?.toString()) {
      let newDomains = JSON.parse(JSON.stringify(this.props.domains));
      newDomains[index] = domain;
      this.props.updateDomains(newDomains);
    }
  };

  // Rejects (and stores nothing) when GDC turns the token down.
  handleTokenSubmit = async (token) => {
    const { dataset } = this.props;
    if (isControlled(dataset)) {
      // The same token unlocks the dataset's other controlled files.
      await unlock(dataset, token);
      window.location.reload();
      return;
    }
    const readsUrl = Object.values(this.props.trackOptions || {})[0]?.url;
    if (readsUrl) {
      await verifyGdcToken(readsUrl, token);
    }
    setGdcToken(token);
    message.success(this.props.t("components.gdc-token-prompt.accepted"));
    this.props.fetchIGVData();
  };

  handleTokenForget = () => {
    clearGdcToken();
    this.props.fetchIGVData();
  };

  toggleVisibility = (visible) => {
    this.setState({ visible });
  };

  render() {
    const {
      t,
      loading,
      title,
      missingFiles,
      filenameTumor,
      filenameTumorIndex,
      filenameNormal,
      filenameNormalIndex,
      filenameTumorRna,
      filenameTumorRnaIndex,
      filenameNormalRna,
      filenameNormalRnaIndex,
      filenameTumorPresent,
      filenameNormalPresent,
      filenameTumorRnaPresent,
      filenameNormalRnaPresent,
      format,
      trackOptions,
      genome,
      auth,
      inViewport,
      error,
      domains,
      chromoBins,
      dataset,
      id,
    } = this.props;
    const { visible } = this.state;
    const tokenNeeded = !!auth?.required && !auth.present;
    let urlTumor = `${dataset.dataPath}${id}/${filenameTumor}`;
    let indexTumorURL = `${dataset.dataPath}${id}/${filenameTumorIndex}`;
    let urlNormal = `${dataset.dataPath}${id}/${filenameNormal}`;
    let indexNormalURL = `${dataset.dataPath}${id}/${filenameNormalIndex}`;
    let urlTumorRna = `${dataset.dataPath}${id}/${filenameTumorRna}`;
    let indexTumorRnaURL = `${dataset.dataPath}${id}/${filenameTumorRnaIndex}`;
    let urlNormalRna = `${dataset.dataPath}${id}/${filenameNormalRna}`;
    let indexNormalRnaURL = `${dataset.dataPath}${id}/${filenameNormalRnaIndex}`;
    return (
      <Wrapper>
        {error ? (
          <ErrorPanel
            avatar={<img src={logo} alt="logo" height={16} />}
            header={
              <Space>
                <span className="ant-pro-menu-item-title">
                  {title || t("components.igv-panel.title")}
                </span>
                <span>{domainsToLocation(chromoBins, domains)}</span>
              </Space>
            }
            title={t("components.igv-panel.error.title")}
            subtitle={t("components.igv-panel.error.subtitle", {
              filename: missingFiles.join(", "),
            })}
            explanationTitle={t(
              "components.genome-panel.error.explanation.title"
            )}
            explanationDescription={error}
          />
        ) : (
          <Card
            style={transitionStyle(inViewport)}
            loading={loading}
            size="small"
            title={
              <Space>
                <span role="img" className="anticon anticon-dashboard">
                  <img src={logo} alt="logo" height={16} />
                </span>
                <span className="ant-pro-menu-item-title">
                  <Space>
                    <span className="ant-pro-menu-item-title">
                      {title || t("components.igv-panel.title")}
                    </span>
                    <span>{domainsToLocation(chromoBins, domains)}</span>
                  </Space>
                </span>
              </Space>
            }
            extra={
              <Space>
                <Tooltip
                  title={
                    visible ? t("components.collapse") : t("components.expand")
                  }
                >
                  <Button
                    type="text"
                    icon={
                      visible ? (
                        <AiOutlineDown style={{ marginTop: 5 }} />
                      ) : (
                        <AiOutlineRight style={{ marginTop: 5 }} />
                      )
                    }
                    size="small"
                    onClick={() => this.toggleVisibility(!visible)}
                  />
                </Tooltip>
                {auth?.present && !isControlled(this.props.dataset) && (
                  <Button type="link" size="small" onClick={this.handleTokenForget}>
                    {t("components.gdc-token-prompt.forget")}
                  </Button>
                )}
                <Tooltip title={t("components.download-as-png-tooltip")}>
                  <Button
                    type="default"
                    shape="circle"
                    disabled={!visible}
                    icon={<AiOutlineDownload style={{ marginTop: 4 }} />}
                    size="small"
                    onClick={() => this.onDownloadButtonClicked()}
                  />
                </Tooltip>
              </Space>
            }
          >
            {visible && (
              <div
                className="ant-wrapper"
                ref={(elem) => (this.container = elem)}
              >
                {tokenNeeded && (
                  <GdcTokenPrompt onSubmit={this.handleTokenSubmit} />
                )}
                {inViewport && !tokenNeeded && (
                  <Row gutter={[margins.gap, 0]}>
                    {domains.map((domain, index) => (
                      <Col
                        key={index}
                        span={Math.ceil(24 / domains.length)}
                        flex={1}
                      >
                        <IgvPlot
                          {...{
                            index,
                            urlTumor,
                            indexTumorURL,
                            urlNormal,
                            indexNormalURL,
                            urlTumorRna,
                            indexTumorRnaURL,
                            urlNormalRna,
                            indexNormalRnaURL,
                            filenameTumorPresent,
                            filenameNormalPresent,
                            filenameTumorRnaPresent,
                            filenameNormalRnaPresent,
                            format,
                            trackOptions,
                            genome,
                            chromoBins,
                            domain,
                            updateDomain: this.handleUpdateDomain,
                          }}
                        />
                      </Col>
                    ))}
                  </Row>
                )}
              </div>
            )}
          </Card>
        )}
      </Wrapper>
    );
  }
}
IgvPanel.propTypes = {
  defaultVisible: PropTypes.bool,
};
IgvPanel.defaultProps = {
  defaultVisible: false,
};
const mapDispatchToProps = (dispatch) => ({
  updateDomains: (domains) => dispatch(updateDomains(domains)),
  fetchIGVData: () => dispatch(igvActions.fetchIGVData()),
});
const mapStateToProps = (state) => ({
  domains: state.Settings.domains,
  chromoBins: state.Settings.chromoBins,
  dataset: state.Settings.dataset,
  id: state.CaseReport.id,
});
export default connect(
  mapStateToProps,
  mapDispatchToProps
)(
  withTranslation("common")(handleViewport(IgvPanel, { rootMargin: "-1.0px" }))
);
